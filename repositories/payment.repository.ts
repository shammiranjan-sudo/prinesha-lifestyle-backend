import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import type { OrderStatus, PaymentStatus } from "@prisma/client";

type DbClient = Prisma.TransactionClient | typeof prisma;

function getClient(client?: DbClient) {
  return client ?? prisma;
}

export class PaymentRepository {
  async runInTransaction<T>(callback: (client: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(callback);
  }

  async findCustomerByUserId(userId: string, client?: DbClient) {
    const db = getClient(client);
    return db.customer.findUnique({
      where: { userId },
      select: {
        id: true,
        userId: true,
      },
    });
  }

  async findOrderForCustomer(customerId: string, orderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.order.findFirst({
      where: {
        id: orderId,
        customerId,
        deletedAt: null,
      },
      select: {
        id: true,
        customerId: true,
        status: true,
        paymentStatus: true,
        total: true,
        currency: true,
      },
    });
  }

  async findPaymentByOrderId(orderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.payment.findFirst({
      where: { orderId },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        providerSignature: true,
        paidAt: true,
        failedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findPaymentByProviderOrderId(providerOrderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.payment.findFirst({
      where: { providerOrderId },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        providerSignature: true,
        paidAt: true,
        failedAt: true,
        createdAt: true,
        updatedAt: true,
        order: {
          select: {
            id: true,
            customerId: true,
            status: true,
            paymentStatus: true,
            total: true,
            currency: true,
          },
        },
      },
    });
  }

  async findPaymentByIdForCustomer(customerId: string, paymentId: string) {
    return prisma.payment.findFirst({
      where: {
        id: paymentId,
        order: {
          customerId,
          deletedAt: null,
        },
      },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        providerSignature: true,
        paidAt: true,
        failedAt: true,
        createdAt: true,
        updatedAt: true,
        order: {
          select: {
            id: true,
            customerId: true,
            status: true,
            paymentStatus: true,
            total: true,
            currency: true,
          },
        },
      },
    });
  }

  async createPayment(data: Prisma.PaymentCreateInput, client?: DbClient) {
    const db = getClient(client);
    return db.payment.create({ data });
  }

  async updatePayment(paymentId: string, data: Prisma.PaymentUpdateInput, client?: DbClient) {
    const db = getClient(client);
    return db.payment.update({
      where: { id: paymentId },
      data,
    });
  }

  async updateOrderStatus(orderId: string, status: OrderStatus, paymentStatus: PaymentStatus, client?: DbClient) {
    const db = getClient(client);
    return db.order.update({
      where: { id: orderId },
      data: {
        status,
        paymentStatus,
        paidAt: status === "PAID" ? new Date() : undefined,
      },
    });
  }
}
