import { ConflictError } from '@/lib/errors';
import { prisma } from '@/lib/db/prisma';
import type { Prisma } from '@prisma/client';
import {
  InventoryTransactionType,
  OrderStatusActorType,
  type OrderStatus,
  type PaymentStatus,
} from '@prisma/client';

type DbClient = Prisma.TransactionClient | typeof prisma;

function getClient(client?: DbClient) {
  return client ?? prisma;
}

export interface OrderStatusActor {
  actorType: OrderStatusActorType;
  actorId?: string;
  reason?: string;
  reference?: string;
}

const SYSTEM_ACTOR: OrderStatusActor = { actorType: OrderStatusActorType.SYSTEM };

/** Shared by `findCartWithItems` (customer) and `findGuestCartWithItems`
 * (guest) so checkout pricing/inventory logic sees an identical shape
 * regardless of who owns the cart. */
const cartWithItemsSelect = {
  id: true,
  customerId: true,
  guestToken: true,
  discountId: true,
  discount: {
    select: {
      id: true,
      code: true,
      type: true,
      amount: true,
      percentage: true,
      active: true,
      startsAt: true,
      endsAt: true,
    },
  },
  items: {
    orderBy: [{ createdAt: 'desc' as const }],
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      variant: {
        select: {
          id: true,
          name: true,
          sku: true,
          price: true,
          inventory: {
            select: {
              quantity: true,
            },
          },
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              gstRate: true,
              taxInclusive: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.CartSelect;

export class OrderRepository {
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
        email: true,
      },
    });
  }

  async findCartWithItems(customerId: string, client?: DbClient) {
    const db = getClient(client);
    return db.cart.findFirst({
      where: { customerId, deletedAt: null },
      select: cartWithItemsSelect,
    });
  }

  /** Guest equivalent of `findCartWithItems`, keyed by the opaque
   * `guestToken` instead of `customerId` (every guest cart has `customerId:
   * null`, so it must never be looked up that way). */
  async findGuestCartWithItems(guestToken: string, client?: DbClient) {
    const db = getClient(client);
    return db.cart.findFirst({
      where: { guestToken, deletedAt: null },
      select: cartWithItemsSelect,
    });
  }

  async findAddress(customerId: string, addressId: string, client?: DbClient) {
    const db = getClient(client);
    return db.address.findFirst({
      where: {
        id: addressId,
        customerId,
        deletedAt: null,
      },
      select: {
        id: true,
        customerId: true,
        fullName: true,
        phone: true,
        line1: true,
        line2: true,
        landmark: true,
        city: true,
        state: true,
        country: true,
        postalCode: true,
        addressType: true,
        isDefaultShipping: true,
        isDefaultBilling: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findDiscountByCode(code: string, client?: DbClient) {
    const db = getClient(client);
    return db.discount.findFirst({
      where: {
        code: {
          equals: code,
          mode: 'insensitive',
        },
        deletedAt: null,
      },
      select: {
        id: true,
        code: true,
        type: true,
        amount: true,
        percentage: true,
        active: true,
        startsAt: true,
        endsAt: true,
      },
    });
  }

  async createOrder(data: Prisma.OrderCreateInput, client?: DbClient) {
    const db = getClient(client);
    const order = await db.order.create({ data });

    await db.orderStatusHistory.create({
      data: {
        order: { connect: { id: order.id } },
        previousStatus: null,
        newStatus: order.status,
        actorType: OrderStatusActorType.CUSTOMER,
        reason: 'Order created',
      },
    });

    return order;
  }

  async createOrderItem(data: Prisma.OrderItemCreateInput, client?: DbClient) {
    const db = getClient(client);
    return db.orderItem.create({ data });
  }

  async createPayment(data: Prisma.PaymentCreateInput, client?: DbClient) {
    const db = getClient(client);
    return db.payment.create({ data });
  }

  async createShipment(data: Prisma.ShipmentCreateInput, client?: DbClient) {
    const db = getClient(client);
    return db.shipment.create({ data });
  }

  async clearCartItems(cartId: string, client?: DbClient) {
    const db = getClient(client);
    return db.cartItem.deleteMany({ where: { cartId } });
  }

  /**
   * Atomically decrements on-hand quantity (conditional on sufficient stock
   * being available, preventing overselling under concurrent requests) and
   * writes the corresponding `InventoryTransaction` ledger row in the same
   * call. Callers must invoke this within an existing transaction (`client`)
   * so the decrement and the ledger entry commit or roll back together.
   */
  async reserveInventory(variantId: string, quantity: number, orderId: string, client?: DbClient) {
    const db = getClient(client);
    const result = await db.inventory.updateMany({
      where: {
        variantId,
        quantity: { gte: quantity },
      },
      data: {
        quantity: { decrement: quantity },
      },
    });

    if (result.count !== 1) {
      throw new ConflictError('Insufficient inventory for requested quantity');
    }

    const inventory = await db.inventory.findUniqueOrThrow({
      where: { variantId },
      select: { quantity: true },
    });

    await db.inventoryTransaction.create({
      data: {
        variant: { connect: { id: variantId } },
        type: InventoryTransactionType.RESERVATION,
        quantityDelta: -quantity,
        quantityAfter: inventory.quantity,
        order: { connect: { id: orderId } },
        reference: orderId,
      },
    });

    return inventory;
  }

  /**
   * Releases every reserved unit for an order back to on-hand stock and
   * writes a matching `InventoryTransaction` (type `RELEASE`) per line, in
   * the same transaction as the order-status change that triggers it (an
   * order moving to `CANCELLED`/`FAILED` — see
   * `INVENTORY_RELEASING_ORDER_STATUSES` and
   * `OrderService.updateAdminOrderStatus`). Callers must run this inside an
   * existing transaction (`client`) so the release and the status change
   * commit or roll back together.
   */
  async releaseInventoryForOrder(orderId: string, reason: string, client?: DbClient) {
    const db = getClient(client);
    const items = await db.orderItem.findMany({
      where: { orderId },
      select: { variantId: true, quantity: true },
    });

    for (const item of items) {
      const inventory = await db.inventory.update({
        where: { variantId: item.variantId },
        data: { quantity: { increment: item.quantity } },
      });

      await db.inventoryTransaction.create({
        data: {
          variant: { connect: { id: item.variantId } },
          type: InventoryTransactionType.RELEASE,
          quantityDelta: item.quantity,
          quantityAfter: inventory.quantity,
          order: { connect: { id: orderId } },
          reference: orderId,
          note: reason,
        },
      });
    }
  }

  async getCustomerOrders(customerId: string, page: number, pageSize: number) {
    const skip = (page - 1) * pageSize;
    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where: { customerId, deletedAt: null },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: pageSize,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentStatus: true,
          total: true,
          subtotal: true,
          shippingFee: true,
          tax: true,
          discountAmount: true,
          couponCode: true,
          createdAt: true,
          updatedAt: true,
          items: {
            select: {
              id: true,
              productName: true,
              sku: true,
              variantName: true,
              quantity: true,
              lineTotal: true,
            },
          },
        },
      }),
      prisma.order.count({ where: { customerId, deletedAt: null } }),
    ]);

    return { items, total };
  }

  async getCustomerOrderById(customerId: string, orderId: string) {
    return prisma.order.findFirst({
      where: { id: orderId, customerId, deletedAt: null },
      include: {
        shippingAddress: true,
        billingAddress: true,
        items: true,
        payments: true,
        shipments: true,
        discount: true,
      },
    });
  }

  async getAdminOrders(page: number, pageSize: number, where: Prisma.OrderWhereInput = {}) {
    const skip = (page - 1) * pageSize;
    const combinedWhere: Prisma.OrderWhereInput = { deletedAt: null, ...where };

    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where: combinedWhere,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          customer: {
            select: { id: true, email: true, fullName: true },
          },
          items: true,
          payments: true,
          shipments: true,
        },
      }),
      prisma.order.count({ where: combinedWhere }),
    ]);

    return { items, total };
  }

  /**
   * `client` matters here specifically: `createOrder`/`createGuestOrder`
   * both call this (via `OrderService.getOrderDetail`) as the last step
   * *inside* their own `runInTransaction` callback, to return the
   * just-created order. Fetching through the bare `prisma` client at that
   * point would run on a separate connection and, under Postgres's default
   * READ COMMITTED isolation, would not see the still-uncommitted insert —
   * it must reuse the same `tx` the insert happened on.
   */
  async getAdminOrderById(orderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.order.findFirst({
      where: { id: orderId, deletedAt: null },
      include: {
        customer: {
          select: { id: true, email: true, fullName: true },
        },
        shippingAddress: true,
        billingAddress: true,
        items: true,
        payments: true,
        shipments: true,
        discount: true,
      },
    });
  }

  /**
   * Looks up an order by its public `orderNumber` with no ownership filter
   * at all — safe only because the caller (`OrderService.getGuestOrder`)
   * additionally requires the order to have a `guestAccessTokenHash` and
   * verifies it via `bcrypt.compare` before ever shaping a response. Without
   * that check this method would let anyone fetch any order by guessing its
   * (not-secret) order number, so it must never be exposed without it.
   */
  async getOrderByOrderNumber(orderNumber: string) {
    return prisma.order.findFirst({
      where: { orderNumber, deletedAt: null },
      include: {
        shippingAddress: true,
        billingAddress: true,
        items: true,
        payments: true,
        shipments: true,
        discount: true,
      },
    });
  }

  /**
   * Updates order/payment status and atomically appends an
   * `OrderStatusHistory` row (skipped when `status` is unchanged, so
   * idempotent re-application of the same status is a no-op for history).
   * Runs in its own transaction when no `client` is supplied so the two
   * writes always commit together.
   */
  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    paymentStatus: PaymentStatus,
    actor: OrderStatusActor = SYSTEM_ACTOR,
    client?: DbClient
  ) {
    const run = async (db: Prisma.TransactionClient | typeof prisma) => {
      const current = await db.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { status: true },
      });

      const updated = await db.order.update({
        where: { id: orderId },
        data: {
          status,
          paymentStatus,
          confirmedAt: status === 'CONFIRMED' ? new Date() : undefined,
          paidAt: status === 'PAID' ? new Date() : undefined,
          cancelledAt: ['CANCELLED', 'FAILED'].includes(status) ? new Date() : undefined,
          shippedAt: status === 'SHIPPED' ? new Date() : undefined,
          deliveredAt: status === 'DELIVERED' ? new Date() : undefined,
          refundedAt: status === 'REFUNDED' ? new Date() : undefined,
        },
      });

      if (current.status !== status) {
        await db.orderStatusHistory.create({
          data: {
            order: { connect: { id: orderId } },
            previousStatus: current.status,
            newStatus: status,
            actorType: actor.actorType,
            actorId: actor.actorId,
            reason: actor.reason,
            reference: actor.reference,
          },
        });
      }

      return updated;
    };

    if (client) {
      return run(client);
    }

    return prisma.$transaction((tx) => run(tx));
  }
}
