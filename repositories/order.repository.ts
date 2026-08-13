import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { type OrderStatus, type PaymentStatus } from "@prisma/client";

type DbClient = Prisma.TransactionClient | typeof prisma;

function getClient(client?: DbClient) {
  return client ?? prisma;
}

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
      select: {
        id: true,
        customerId: true,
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
          orderBy: [{ createdAt: "desc" }],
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
      },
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
          mode: "insensitive",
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
    return db.order.create({ data });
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

  async reserveInventory(variantId: string, quantity: number, client?: DbClient) {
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
      throw new ConflictError("Insufficient inventory for requested quantity");
    }

    return result;
  }

  async getCustomerOrders(customerId: string, page: number, pageSize: number) {
    const skip = (page - 1) * pageSize;
    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where: { customerId, deletedAt: null },
        orderBy: [{ createdAt: "desc" }],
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

  async getAdminOrders(page: number, pageSize: number) {
    const skip = (page - 1) * pageSize;
    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where: { deletedAt: null },
        orderBy: [{ createdAt: "desc" }],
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
      prisma.order.count({ where: { deletedAt: null } }),
    ]);

    return { items, total };
  }

  async getAdminOrderById(orderId: string) {
    return prisma.order.findFirst({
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

  async updateOrderStatus(orderId: string, status: OrderStatus, paymentStatus: PaymentStatus) {
    return prisma.order.update({
      where: { id: orderId },
      data: {
        status,
        paymentStatus,
        confirmedAt: status === "CONFIRMED" ? new Date() : undefined,
        paidAt: status === "PAID" ? new Date() : undefined,
        cancelledAt: ["CANCELED", "CANCELLED", "FAILED"].includes(status) ? new Date() : undefined,
        shippedAt: status === "SHIPPED" ? new Date() : undefined,
        deliveredAt: status === "DELIVERED" ? new Date() : undefined,
        refundedAt: status === "REFUNDED" ? new Date() : undefined,
      },
    });
  }
}
