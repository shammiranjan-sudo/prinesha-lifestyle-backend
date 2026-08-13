import Razorpay from "razorpay";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { ROLES } from "@/constants";
import { PaymentRepository } from "@/repositories/payment.repository";
import type { AuthenticatedUser } from "@/types";
import type { CreateRazorpayOrderInput, VerifyRazorpayPaymentInput } from "@/validators/payment.validators";
import { OrderStatus, PaymentStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

export class PaymentService {
  private readonly repository = new PaymentRepository();

  private assertCustomer(user: AuthenticatedUser) {
    if (user.role !== ROLES.CUSTOMER) {
      throw new ForbiddenError();
    }
  }

  private getRazorpayClient() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      throw new ValidationError("Razorpay credentials are not configured");
    }

    return new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }

  private verifySignature(signature: string, orderId: string, paymentId: string) {
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      throw new ValidationError("Razorpay credentials are not configured");
    }

    const { validatePaymentVerification } = require("razorpay/dist/utils/razorpay-utils") as {
      validatePaymentVerification: (params: Record<string, string>, signature: string, secret: string) => boolean;
    };

    return validatePaymentVerification({ order_id: orderId, payment_id: paymentId }, signature, keySecret);
  }

  async createRazorpayOrder(user: AuthenticatedUser, input: CreateRazorpayOrderInput) {
    this.assertCustomer(user);

    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError("Customer");
    }

    const order = await this.repository.findOrderForCustomer(customer.id, input.orderId);
    if (!order) {
      throw new NotFoundError("Order");
    }

    if (order.status !== OrderStatus.PENDING) {
      throw new ConflictError("Order is not in a payable state");
    }

    const payment = await this.repository.findPaymentByOrderId(order.id);
    if (!payment) {
      throw new NotFoundError("Payment");
    }

    if (payment.status === PaymentStatus.COMPLETED || payment.status === PaymentStatus.CAPTURED) {
      throw new ConflictError("Payment already completed");
    }

    if (payment.providerOrderId && payment.provider === "razorpay") {
      return {
        id: payment.providerOrderId,
        amount: roundCurrency(Number(payment.amount)),
        currency: payment.currency,
        orderId: order.id,
        keyId: process.env.RAZORPAY_KEY_ID,
      };
    }

    if (Number(order.total) !== Number(payment.amount)) {
      throw new ValidationError("Order total does not match payment amount");
    }

    const razorpay = this.getRazorpayClient();
    const createdOrder = await razorpay.orders.create({
      amount: Math.round(Number(payment.amount) * 100),
      currency: payment.currency,
      receipt: order.id,
      notes: {
        orderId: order.id,
      },
    });

    const updatedPayment = await this.repository.runInTransaction(async (tx) => {
      const nextPayment = await this.repository.updatePayment(
        payment.id,
        {
          provider: "razorpay",
          providerOrderId: createdOrder.id,
          status: PaymentStatus.AUTHORIZED,
        },
        tx,
      );
      await this.repository.updateOrderStatus(order.id, OrderStatus.PENDING, PaymentStatus.AUTHORIZED, tx);
      return nextPayment;
    });

    return {
      id: createdOrder.id,
      amount: roundCurrency(Number(updatedPayment.amount)),
      currency: updatedPayment.currency,
      orderId: order.id,
      keyId: process.env.RAZORPAY_KEY_ID,
    };
  }

  async verifyPayment(user: AuthenticatedUser, input: VerifyRazorpayPaymentInput) {
    this.assertCustomer(user);

    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError("Customer");
    }

    const order = await this.repository.findOrderForCustomer(customer.id, input.orderId);
    if (!order) {
      throw new NotFoundError("Order");
    }

    const payment = await this.repository.findPaymentByOrderId(order.id);
    if (!payment) {
      throw new NotFoundError("Payment");
    }

    if (payment.providerOrderId !== input.razorpayOrderId) {
      throw new ValidationError("Razorpay order mismatch");
    }

    if (payment.status === PaymentStatus.COMPLETED || payment.status === PaymentStatus.CAPTURED) {
      return {
        success: true,
        paymentId: payment.id,
        orderId: order.id,
        status: payment.status,
      };
    }

    if (payment.status === PaymentStatus.FAILED) {
      return {
        success: false,
        paymentId: payment.id,
        orderId: order.id,
        status: PaymentStatus.FAILED,
      };
    }

    const isValidSignature = this.verifySignature(input.razorpaySignature, input.razorpayOrderId, input.razorpayPaymentId);
    if (!isValidSignature) {
      await this.repository.runInTransaction(async (tx) => {
        await this.repository.updatePayment(
          payment.id,
          {
            status: PaymentStatus.FAILED,
            failedAt: new Date(),
          },
          tx,
        );
        await this.repository.updateOrderStatus(order.id, OrderStatus.FAILED, PaymentStatus.FAILED, tx);
      });

      return {
        success: false,
        paymentId: payment.id,
        orderId: order.id,
        status: PaymentStatus.FAILED,
      };
    }

    await this.repository.runInTransaction(async (tx) => {
      await this.repository.updatePayment(
        payment.id,
        {
          providerPaymentId: input.razorpayPaymentId,
          providerSignature: input.razorpaySignature,
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
        tx,
      );
      await this.repository.updateOrderStatus(order.id, OrderStatus.PAID, PaymentStatus.COMPLETED, tx);
    });

    return {
      success: true,
      paymentId: payment.id,
      orderId: order.id,
      status: PaymentStatus.COMPLETED,
    };
  }

  async getPayment(user: AuthenticatedUser, paymentId: string) {
    this.assertCustomer(user);

    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError("Customer");
    }

    const payment = await this.repository.findPaymentByIdForCustomer(customer.id, paymentId);
    if (!payment) {
      throw new NotFoundError("Payment");
    }

    return {
      id: payment.id,
      orderId: payment.orderId,
      status: payment.status,
      amount: normalizeDecimal(payment.amount),
      currency: payment.currency,
      provider: payment.provider,
      providerOrderId: payment.providerOrderId,
      providerPaymentId: payment.providerPaymentId,
      providerSignature: payment.providerSignature,
      paidAt: payment.paidAt,
      failedAt: payment.failedAt,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
      order: payment.order,
    };
  }
}
