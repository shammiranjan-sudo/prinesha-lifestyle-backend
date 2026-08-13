import { prisma } from '@/lib/db/prisma';
import { OrderStatus, PaymentStatus } from '@prisma/client';

export class DashboardRepository {
  async getOrderCounts() {
    const [total, pending, paid] = await Promise.all([
      prisma.order.count({ where: { deletedAt: null } }),
      prisma.order.count({ where: { deletedAt: null, status: OrderStatus.PENDING } }),
      prisma.order.count({ where: { deletedAt: null, paymentStatus: PaymentStatus.COMPLETED } }),
    ]);

    return { total, pending, paid };
  }

  async getRevenueSummary(since: Date) {
    const result = await prisma.order.aggregate({
      where: { deletedAt: null, paymentStatus: PaymentStatus.COMPLETED, paidAt: { gte: since } },
      _sum: { total: true },
      _count: true,
    });

    return { total: result._sum.total ?? null, orderCount: result._count };
  }

  async getLowStockVariants(threshold: number, limit: number) {
    return prisma.inventory.findMany({
      where: { quantity: { lte: threshold } },
      orderBy: [{ quantity: 'asc' }],
      take: limit,
      include: {
        variant: {
          select: {
            id: true,
            name: true,
            sku: true,
            product: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
  }

  async getCustomerCount() {
    return prisma.customer.count({ where: { deletedAt: null } });
  }

  async getRecentOrders(limit: number) {
    return prisma.order.findMany({
      where: { deletedAt: null },
      orderBy: [{ createdAt: 'desc' }],
      take: limit,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        total: true,
        createdAt: true,
        guestEmail: true,
        customer: { select: { id: true, email: true, fullName: true } },
      },
    });
  }

  async getPaymentFailureCount(since: Date) {
    return prisma.payment.count({
      where: { status: PaymentStatus.FAILED, createdAt: { gte: since } },
    });
  }
}
