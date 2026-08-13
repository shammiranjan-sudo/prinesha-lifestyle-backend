import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/errors';
import { ROLES } from '@/constants';
import {
  ADMIN_ASSIGNABLE_ORDER_STATUSES,
  INVENTORY_RELEASING_ORDER_STATUSES,
  isValidOrderStatusTransition,
} from '@/constants/order-status.constants';
import { createLogger } from '@/lib/logger';
import { OrderRepository } from '@/repositories/order.repository';
import type { AuthenticatedUser } from '@/types';
import type {
  OrderCreateInput,
  AdminOrderQueryInput,
  AdminOrderStatusUpdateInput,
  OrderQueryInput,
} from '@/validators/order.validators';
import type { GuestAddressInput, GuestCheckoutInput } from '@/validators/guest-checkout.validators';
import {
  Prisma,
  OrderStatus,
  OrderStatusActorType,
  PaymentStatus,
  ShipmentStatus,
} from '@prisma/client';

const log = createLogger('service:order');

type OrderItemShape = {
  id: string;
  productName: string | null;
  sku: string | null;
  variantName: string | null;
  productImage: string | null;
  quantity: number;
  unitPrice: Prisma.Decimal | number | null;
  discountAmount: Prisma.Decimal | number | null;
  taxAmount: Prisma.Decimal | number | null;
  shippingAmount: Prisma.Decimal | number | null;
  lineTotal: Prisma.Decimal | number | null;
  totalPrice: Prisma.Decimal | number | null;
};

type OrderDetailShape = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  currency: string;
  subtotal: Prisma.Decimal | number | null;
  tax: Prisma.Decimal | number | null;
  shippingFee: Prisma.Decimal | number | null;
  discountAmount: Prisma.Decimal | number | null;
  total: Prisma.Decimal | number | null;
  couponCode: string | null;
  shippingMethod: string | null;
  estimatedDeliveryDate: Date | null;
  confirmedAt: Date | null;
  paidAt: Date | null;
  cancelledAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: OrderItemShape[];
  shippingAddress?: unknown;
  billingAddress?: unknown;
  shippingAddressSnapshot?: unknown;
  billingAddressSnapshot?: unknown;
  guestEmail?: string | null;
  guestPhone?: string | null;
  payments?: Array<{
    id: string;
    status: string;
    amount: Prisma.Decimal | number | null;
    method: string | null;
    provider: string | null;
    paidAt: Date | null;
    failedAt: Date | null;
    refundedAt: Date | null;
  }>;
  shipments?: Array<{
    id: string;
    shipmentStatus: string;
    trackingNumber: string | null;
    trackingUrl: string | null;
    carrier: string | null;
    shippingMethod: string | null;
    estimatedDeliveryDate: Date | null;
    shippedAt: Date | null;
    deliveredAt: Date | null;
  }>;
};

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * Derives the `paymentStatus` side-effect (if any) of an *admin-initiated*
 * order-status transition. Deliberately conservative: fulfillment-only
 * transitions (`PROCESSING`, `CONFIRMED`, `PACKED`, `SHIPPED`, `DELIVERED`,
 * `COMPLETED`, `CANCELLED`) never touch `paymentStatus` at all — an admin
 * marking an order "delivered" must never have the side effect of also
 * marking it "paid". Only `FAILED` and `REFUNDED` have an unambiguous
 * payment implication. This is what actually enforces "an admin cannot mark
 * an unpaid order as paid": `PAID` is never a value this function — or
 * `ADMIN_ASSIGNABLE_ORDER_STATUSES` — can produce; only
 * `PaymentService.verifyPayment`/`reconcileFromWebhook` ever set it.
 */
function derivePaymentStatusForAdminTransition(
  currentPaymentStatus: PaymentStatus,
  nextOrderStatus: OrderStatus
): PaymentStatus {
  if (nextOrderStatus === OrderStatus.FAILED) {
    return PaymentStatus.FAILED;
  }
  if (nextOrderStatus === OrderStatus.REFUNDED) {
    return PaymentStatus.REFUNDED;
  }
  return currentPaymentStatus;
}

export class OrderService {
  private readonly repository = new OrderRepository();

  private assertCustomer(user: AuthenticatedUser) {
    if (user.role !== ROLES.CUSTOMER) {
      throw new ForbiddenError();
    }
  }

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  private calculateSubtotal(
    items: Array<{
      quantity: number;
      unitPrice: Prisma.Decimal | number;
      variant: { price: Prisma.Decimal | number };
    }>
  ) {
    return roundCurrency(
      items.reduce(
        (sum, item) => sum + Number(item.unitPrice ?? item.variant.price) * item.quantity,
        0
      )
    );
  }

  private calculateTax(
    items: Array<{
      quantity: number;
      unitPrice: Prisma.Decimal | number;
      variant: {
        price: Prisma.Decimal | number;
        product: { gstRate: Prisma.Decimal | number | null; taxInclusive: boolean };
      };
    }>
  ) {
    return roundCurrency(
      items.reduce((sum, item) => {
        const price = Number(item.unitPrice ?? item.variant.price);
        const itemTotal = price * item.quantity;
        const gstRate = Number(item.variant.product.gstRate ?? 0);

        if (gstRate <= 0) {
          return sum;
        }

        if (item.variant.product.taxInclusive) {
          return sum + itemTotal * (gstRate / (100 + gstRate));
        }

        return sum + itemTotal * (gstRate / 100);
      }, 0)
    );
  }

  private calculateShipping(subtotal: number) {
    if (subtotal <= 0) {
      return 0;
    }
    if (subtotal >= 1000) {
      return 0;
    }
    return 49.99;
  }

  private calculateDiscount(
    subtotal: number,
    coupon: {
      type: string;
      amount: Prisma.Decimal | number | null;
      percentage: number | null;
    } | null
  ) {
    if (!coupon) {
      return 0;
    }

    if (coupon.type === 'PERCENTAGE') {
      const percentage = coupon.percentage ?? 0;
      return roundCurrency(subtotal * (percentage / 100));
    }

    return roundCurrency(Number(coupon.amount ?? 0));
  }

  private validateCoupon(
    coupon: { active: boolean; startsAt: Date; endsAt: Date } | null,
    subtotal: number
  ) {
    if (!coupon) {
      return;
    }

    const now = new Date();
    if (!coupon.active) {
      throw new ConflictError('Coupon is not active');
    }
    if (coupon.startsAt > now) {
      throw new ConflictError('Coupon is not active yet');
    }
    if (coupon.endsAt < now) {
      throw new ConflictError('Coupon has expired');
    }
    if (subtotal < 0) {
      throw new ConflictError('Coupon minimum order value not met');
    }
  }

  async createOrder(user: AuthenticatedUser, input: OrderCreateInput) {
    this.assertCustomer(user);

    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError('Customer');
    }

    return this.repository.runInTransaction(async (tx) => {
      const cart = await this.repository.findCartWithItems(customer.id, tx);
      if (!cart) {
        throw new NotFoundError('Cart');
      }

      if (!cart.items.length) {
        throw new ValidationError('Cart is empty');
      }

      const shippingAddress = await this.repository.findAddress(
        customer.id,
        input.shippingAddressId,
        tx
      );
      const billingAddress = await this.repository.findAddress(
        customer.id,
        input.billingAddressId,
        tx
      );

      if (!shippingAddress) {
        throw new NotFoundError('Shipping address');
      }

      if (!billingAddress) {
        throw new NotFoundError('Billing address');
      }

      const subtotal = this.calculateSubtotal(cart.items);
      const coupon = cart.discount
        ? {
            id: cart.discount.id,
            code: cart.discount.code,
            type: cart.discount.type,
            amount: cart.discount.amount,
            percentage: cart.discount.percentage,
            active: cart.discount.active,
            startsAt: cart.discount.startsAt,
            endsAt: cart.discount.endsAt,
          }
        : null;

      this.validateCoupon(coupon, subtotal);
      const discountAmount = this.calculateDiscount(subtotal, coupon);
      const tax = this.calculateTax(cart.items);
      const shippingFee = this.calculateShipping(subtotal);
      const total = roundCurrency(subtotal - discountAmount + tax + shippingFee);

      for (const item of cart.items) {
        const inventory = item.variant.inventory?.quantity ?? 0;
        if (inventory < item.quantity) {
          throw new ConflictError('Insufficient inventory for requested quantity');
        }
      }

      const orderNumber = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000000)
        .toString()
        .padStart(6, '0')}`;
      let order;
      try {
        order = await this.repository.createOrder(
          {
            orderNumber,
            idempotencyKey: cart.id,
            customer: { connect: { id: customer.id } },
            shippingAddress: { connect: { id: shippingAddress.id } },
            billingAddress: { connect: { id: billingAddress.id } },
            status: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.PENDING,
            currency: 'INR',
            subtotal,
            tax,
            shippingFee,
            discountAmount,
            total,
            couponCode: coupon?.code ?? null,
            shippingMethod: null,
            estimatedDeliveryDate: null,
            discount: coupon ? { connect: { id: coupon.id } } : undefined,
          },
          tx
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictError('An order for this cart has already been created');
        }
        throw error;
      }

      for (const item of cart.items) {
        await this.repository.reserveInventory(item.variant.id, item.quantity, order.id, tx);
        await this.repository.createOrderItem(
          {
            order: { connect: { id: order.id } },
            variant: { connect: { id: item.variant.id } },
            productName: item.variant.product.name,
            sku: item.variant.sku,
            variantName: item.variant.name,
            productImage: null,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: 0,
            taxAmount: 0,
            shippingAmount: 0,
            lineTotal: item.unitPrice.mul(item.quantity),
            totalPrice: item.unitPrice.mul(item.quantity),
          },
          tx
        );
      }

      await this.repository.createPayment(
        {
          order: { connect: { id: order.id } },
          method: 'PENDING',
          provider: null,
          providerOrderId: null,
          providerPaymentId: null,
          providerSignature: null,
          status: PaymentStatus.PENDING,
          amount: total,
          currency: 'INR',
          failureReason: null,
          idempotencyKey: null,
        },
        tx
      );

      await this.repository.createShipment(
        {
          order: { connect: { id: order.id } },
          trackingNumber: null,
          trackingUrl: null,
          carrier: null,
          shippingMethod: null,
          awb: null,
          shipmentStatus: ShipmentStatus.PENDING,
          estimatedDeliveryDate: null,
        },
        tx
      );

      await this.repository.clearCartItems(cart.id, tx);

      return this.getOrderDetail(order.id, tx);
    });
  }

  /**
   * Guest equivalent of `createOrder`. Deliberately kept as a separate,
   * parallel method rather than folded into `createOrder` behind a
   * conditional: `createOrder`'s existing behavior for authenticated
   * customers must not change in any way, and the two flows differ in real
   * structural ways (an `Address` FK vs. an immutable JSON snapshot, a
   * `Customer` connect vs. bare contact fields). What *is* shared — pricing,
   * tax, coupon validation, inventory re-checking, idempotent order
   * creation, atomic inventory reservation, payment/shipment stub creation —
   * all runs through the exact same private helpers `createOrder` uses, so
   * the two flows can never compute a different total for the same cart.
   *
   * No `Customer` row is created or required. Returns the order detail plus
   * a one-time `guestAccessToken` (raw) — this is the only moment the raw
   * token is ever available; only its bcrypt hash is persisted
   * (`Order.guestAccessTokenHash`), so it cannot be recovered later, only
   * re-verified.
   */
  async createGuestOrder(guestToken: string, input: GuestCheckoutInput) {
    return this.repository.runInTransaction(async (tx) => {
      const cart = await this.repository.findGuestCartWithItems(guestToken, tx);
      if (!cart) {
        throw new NotFoundError('Cart');
      }

      if (!cart.items.length) {
        throw new ValidationError('Cart is empty');
      }

      const subtotal = this.calculateSubtotal(cart.items);
      const coupon = cart.discount
        ? {
            id: cart.discount.id,
            code: cart.discount.code,
            type: cart.discount.type,
            amount: cart.discount.amount,
            percentage: cart.discount.percentage,
            active: cart.discount.active,
            startsAt: cart.discount.startsAt,
            endsAt: cart.discount.endsAt,
          }
        : null;

      this.validateCoupon(coupon, subtotal);
      const discountAmount = this.calculateDiscount(subtotal, coupon);
      const tax = this.calculateTax(cart.items);
      const shippingFee = this.calculateShipping(subtotal);
      const total = roundCurrency(subtotal - discountAmount + tax + shippingFee);

      for (const item of cart.items) {
        const inventory = item.variant.inventory?.quantity ?? 0;
        if (inventory < item.quantity) {
          throw new ConflictError('Insufficient inventory for requested quantity');
        }
      }

      const billingAddress: GuestAddressInput = input.billingSameAsShipping
        ? input.shippingAddress
        : (input.billingAddress ?? input.shippingAddress);

      const orderNumber = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000000)
        .toString()
        .padStart(6, '0')}`;
      const rawGuestAccessToken = crypto.randomBytes(24).toString('base64url');
      const guestAccessTokenHash = await bcrypt.hash(rawGuestAccessToken, 10);

      let order;
      try {
        order = await this.repository.createOrder(
          {
            orderNumber,
            idempotencyKey: cart.id,
            status: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.PENDING,
            currency: 'INR',
            subtotal,
            tax,
            shippingFee,
            discountAmount,
            total,
            couponCode: coupon?.code ?? null,
            shippingMethod: null,
            estimatedDeliveryDate: null,
            discount: coupon ? { connect: { id: coupon.id } } : undefined,
            guestEmail: input.email,
            guestPhone: input.phone,
            guestAccessTokenHash,
            shippingAddressSnapshot: input.shippingAddress,
            billingAddressSnapshot: billingAddress,
          },
          tx
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictError('An order for this cart has already been created');
        }
        throw error;
      }

      for (const item of cart.items) {
        await this.repository.reserveInventory(item.variant.id, item.quantity, order.id, tx);
        await this.repository.createOrderItem(
          {
            order: { connect: { id: order.id } },
            variant: { connect: { id: item.variant.id } },
            productName: item.variant.product.name,
            sku: item.variant.sku,
            variantName: item.variant.name,
            productImage: null,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: 0,
            taxAmount: 0,
            shippingAmount: 0,
            lineTotal: item.unitPrice.mul(item.quantity),
            totalPrice: item.unitPrice.mul(item.quantity),
          },
          tx
        );
      }

      await this.repository.createPayment(
        {
          order: { connect: { id: order.id } },
          method: 'PENDING',
          provider: null,
          providerOrderId: null,
          providerPaymentId: null,
          providerSignature: null,
          status: PaymentStatus.PENDING,
          amount: total,
          currency: 'INR',
          failureReason: null,
          idempotencyKey: null,
        },
        tx
      );

      await this.repository.createShipment(
        {
          order: { connect: { id: order.id } },
          trackingNumber: null,
          trackingUrl: null,
          carrier: null,
          shippingMethod: null,
          awb: null,
          shipmentStatus: ShipmentStatus.PENDING,
          estimatedDeliveryDate: null,
        },
        tx
      );

      await this.repository.clearCartItems(cart.id, tx);

      log.info({ orderId: order.id, orderNumber: order.orderNumber }, 'Guest order created');

      const detail = await this.getOrderDetail(order.id, tx);
      return { ...detail, guestAccessToken: rawGuestAccessToken };
    });
  }

  /**
   * Secure, unauthenticated order-confirmation lookup for guest checkout.
   * Never trusts `orderNumber` alone (it is not secret) — the caller must
   * also present the raw `guestAccessToken` handed back once by
   * `createGuestOrder`, verified here against its bcrypt hash. An order with
   * no `guestAccessTokenHash` at all (i.e. an authenticated customer's
   * order) is always rejected, so this can never be used to enumerate or
   * read another customer's order. Mismatches and "no such order" both
   * throw the same `NotFoundError` so the response can't be used to confirm
   * whether a given order number exists.
   */
  async getGuestOrder(orderNumber: string, token: string) {
    const order = await this.repository.getOrderByOrderNumber(orderNumber);
    if (!order || !order.guestAccessTokenHash) {
      throw new NotFoundError('Order');
    }

    const tokenMatches = await bcrypt.compare(token, order.guestAccessTokenHash);
    if (!tokenMatches) {
      throw new NotFoundError('Order');
    }

    return this.shapeOrderDetail(order);
  }

  async listCustomerOrders(user: AuthenticatedUser, query: OrderQueryInput) {
    this.assertCustomer(user);
    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError('Customer');
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const result = await this.repository.getCustomerOrders(customer.id, page, pageSize);
    return {
      items: result.items.map((item) => ({
        id: item.id,
        orderNumber: item.orderNumber,
        status: item.status,
        paymentStatus: item.paymentStatus,
        total: normalizeDecimal(item.total),
        subtotal: normalizeDecimal(item.subtotal),
        shippingFee: normalizeDecimal(item.shippingFee),
        tax: normalizeDecimal(item.tax),
        discountAmount: normalizeDecimal(item.discountAmount),
        couponCode: item.couponCode,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        items: item.items.map((orderItem) => ({
          id: orderItem.id,
          productName: orderItem.productName,
          sku: orderItem.sku,
          variantName: orderItem.variantName,
          quantity: orderItem.quantity,
          lineTotal: normalizeDecimal(orderItem.lineTotal),
        })),
      })),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async getCustomerOrder(user: AuthenticatedUser, orderId: string) {
    this.assertCustomer(user);
    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError('Customer');
    }

    const order = await this.repository.getCustomerOrderById(customer.id, orderId);
    if (!order) {
      throw new NotFoundError('Order');
    }

    return this.shapeOrderDetail(order);
  }

  /**
   * Admin view of one customer's order history — same underlying query as
   * `listCustomerOrders` (`OrderRepository.getCustomerOrders`), but keyed by
   * a `customerId` the admin supplies rather than one derived from the
   * caller's own session, and gated by `assertAdmin` instead of
   * `assertCustomer`. Used by `AdminCustomerService`/`GET
   * /api/admin/customers/[id]/orders`.
   */
  async listOrdersForCustomerAdmin(
    user: AuthenticatedUser,
    customerId: string,
    query: OrderQueryInput
  ) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const result = await this.repository.getCustomerOrders(customerId, page, pageSize);

    return {
      items: result.items.map((item) => ({
        id: item.id,
        orderNumber: item.orderNumber,
        status: item.status,
        paymentStatus: item.paymentStatus,
        total: normalizeDecimal(item.total),
        subtotal: normalizeDecimal(item.subtotal),
        shippingFee: normalizeDecimal(item.shippingFee),
        tax: normalizeDecimal(item.tax),
        discountAmount: normalizeDecimal(item.discountAmount),
        couponCode: item.couponCode,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        items: item.items.map((orderItem) => ({
          id: orderItem.id,
          productName: orderItem.productName,
          sku: orderItem.sku,
          variantName: orderItem.variantName,
          quantity: orderItem.quantity,
          lineTotal: normalizeDecimal(orderItem.lineTotal),
        })),
      })),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async listAdminOrders(user: AuthenticatedUser, query: AdminOrderQueryInput) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.OrderWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.paymentStatus) {
      where.paymentStatus = query.paymentStatus;
    }
    if (query.dateFrom || query.dateTo) {
      where.createdAt = {
        ...(query.dateFrom ? { gte: query.dateFrom } : {}),
        ...(query.dateTo ? { lte: query.dateTo } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search, mode: 'insensitive' } },
        { guestEmail: { contains: query.search, mode: 'insensitive' } },
        { customer: { email: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const result = await this.repository.getAdminOrders(page, pageSize, where);
    return {
      items: result.items.map((item) => ({
        id: item.id,
        orderNumber: item.orderNumber,
        customer: item.customer,
        status: item.status,
        paymentStatus: item.paymentStatus,
        total: normalizeDecimal(item.total),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async getAdminOrder(user: AuthenticatedUser, orderId: string) {
    this.assertAdmin(user);
    const order = await this.repository.getAdminOrderById(orderId);
    if (!order) {
      throw new NotFoundError('Order');
    }

    return this.shapeOrderDetail(order);
  }

  /**
   * Admin-driven fulfillment status transition. Three safeguards, all
   * required by the production order state machine:
   *
   *  1. `nextStatus` must be in `ADMIN_ASSIGNABLE_ORDER_STATUSES` — `PAID`
   *     is not in that list, so an admin can never mark an order paid by
   *     fiat; only `PaymentService` (client-verify / Razorpay webhook) ever
   *     sets `PAID`, and both paths are already audited.
   *  2. The transition from the order's *current* status must be listed in
   *     `ORDER_STATUS_TRANSITIONS` — arbitrary jumps (e.g. `PENDING` straight
   *     to `DELIVERED`) are rejected.
   *  3. `derivePaymentStatusForAdminTransition` only ever touches
   *     `paymentStatus` for `FAILED`/`REFUNDED` targets — every other
   *     transition leaves it exactly as it was.
   *
   * Cancelling or failing an order also releases its reserved inventory
   * (`releaseInventoryForOrder`, writing `InventoryTransaction` `RELEASE`
   * rows) in the same transaction as the status change, so stock and order
   * state can never drift apart.
   */
  async updateAdminOrderStatus(
    user: AuthenticatedUser,
    orderId: string,
    input: AdminOrderStatusUpdateInput
  ) {
    this.assertAdmin(user);
    const order = await this.repository.getAdminOrderById(orderId);
    if (!order) {
      throw new NotFoundError('Order');
    }

    const nextStatus = OrderStatus[input.status as keyof typeof OrderStatus];

    if (!ADMIN_ASSIGNABLE_ORDER_STATUSES.includes(nextStatus)) {
      throw new ConflictError(`Admins cannot set order status to ${nextStatus}`);
    }

    if (!isValidOrderStatusTransition(order.status, nextStatus)) {
      throw new ConflictError(`Cannot transition order from ${order.status} to ${nextStatus}`);
    }

    const nextPaymentStatus = derivePaymentStatusForAdminTransition(
      order.paymentStatus,
      nextStatus
    );

    const updated = await this.repository.runInTransaction(async (tx) => {
      const result = await this.repository.updateOrderStatus(
        order.id,
        nextStatus,
        nextPaymentStatus,
        {
          actorType: OrderStatusActorType.ADMIN,
          actorId: user.id,
          reason: input.reason,
        },
        tx
      );

      if (INVENTORY_RELEASING_ORDER_STATUSES.includes(nextStatus)) {
        await this.repository.releaseInventoryForOrder(
          order.id,
          input.reason ?? `Order ${nextStatus.toLowerCase()} by admin`,
          tx
        );
      }

      return result;
    });

    log.info(
      { orderId: order.id, from: order.status, to: nextStatus, actorId: user.id },
      'Admin updated order status'
    );

    return this.shapeOrderDetail({
      ...order,
      ...updated,
    });
  }

  private async getOrderDetail(orderId: string, tx?: Prisma.TransactionClient) {
    const order = await this.repository.getAdminOrderById(orderId, tx);
    if (!order) {
      throw new NotFoundError('Order');
    }
    return this.shapeOrderDetail(order);
  }

  private shapeOrderDetail(order: OrderDetailShape) {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      currency: order.currency,
      subtotal: normalizeDecimal(order.subtotal),
      tax: normalizeDecimal(order.tax),
      shippingFee: normalizeDecimal(order.shippingFee),
      discountAmount: normalizeDecimal(order.discountAmount),
      total: normalizeDecimal(order.total),
      couponCode: order.couponCode,
      shippingMethod: order.shippingMethod,
      estimatedDeliveryDate: order.estimatedDeliveryDate,
      confirmedAt: order.confirmedAt,
      paidAt: order.paidAt,
      cancelledAt: order.cancelledAt,
      shippedAt: order.shippedAt,
      deliveredAt: order.deliveredAt,
      refundedAt: order.refundedAt,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      items: order.items.map((item: OrderItemShape) => ({
        id: item.id,
        productName: item.productName,
        sku: item.sku,
        variantName: item.variantName,
        productImage: item.productImage,
        quantity: item.quantity,
        unitPrice: normalizeDecimal(item.unitPrice),
        discountAmount: normalizeDecimal(item.discountAmount),
        taxAmount: normalizeDecimal(item.taxAmount),
        shippingAmount: normalizeDecimal(item.shippingAmount),
        lineTotal: normalizeDecimal(item.lineTotal),
        totalPrice: normalizeDecimal(item.totalPrice),
      })),
      guestEmail: order.guestEmail ?? null,
      guestPhone: order.guestPhone ?? null,
      addresses: {
        // Authenticated orders resolve a saved `Address` row; guest orders
        // have none (no `Customer` to own one) and fall back to the
        // immutable snapshot captured at checkout — see `Order.shippingAddressSnapshot`.
        shipping: order.shippingAddress ?? order.shippingAddressSnapshot ?? null,
        billing: order.billingAddress ?? order.billingAddressSnapshot ?? null,
      },
      paymentSummary: order.payments?.[0]
        ? {
            id: order.payments[0].id,
            status: order.payments[0].status,
            amount: normalizeDecimal(order.payments[0].amount),
            method: order.payments[0].method,
            provider: order.payments[0].provider,
            paidAt: order.payments[0].paidAt,
            failedAt: order.payments[0].failedAt,
            refundedAt: order.payments[0].refundedAt,
          }
        : null,
      shipmentSummary: order.shipments?.[0]
        ? {
            id: order.shipments[0].id,
            shipmentStatus: order.shipments[0].shipmentStatus,
            trackingNumber: order.shipments[0].trackingNumber,
            trackingUrl: order.shipments[0].trackingUrl,
            carrier: order.shipments[0].carrier,
            shippingMethod: order.shipments[0].shippingMethod,
            estimatedDeliveryDate: order.shipments[0].estimatedDeliveryDate,
            shippedAt: order.shipments[0].shippedAt,
            deliveredAt: order.shipments[0].deliveredAt,
          }
        : null,
    };
  }
}
