import { ROLES } from '@/constants';
import { ForbiddenError } from '@/lib/errors';
import { DashboardRepository } from '@/repositories/dashboard.repository';
import type { AuthenticatedUser } from '@/types';
import type { Prisma } from '@prisma/client';

const REVENUE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const LOW_STOCK_THRESHOLD = 10;
const LOW_STOCK_LIMIT = 20;
const RECENT_ORDERS_LIMIT = 10;

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

/**
 * Aggregated operational summary only — counts, sums, and short recent-item
 * lists. Deliberately not a general analytics/reporting endpoint (no
 * date-range picker, no charting series, no exports): this exists to answer
 * "how is the store doing right now", not to replace a BI tool.
 */
export class DashboardService {
  private readonly repository = new DashboardRepository();

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  async getSummary(user: AuthenticatedUser) {
    this.assertAdmin(user);

    const since = new Date(Date.now() - REVENUE_WINDOW_MS);

    const [orderCounts, revenue, lowStock, customerCount, recentOrders, paymentFailures] =
      await Promise.all([
        this.repository.getOrderCounts(),
        this.repository.getRevenueSummary(since),
        this.repository.getLowStockVariants(LOW_STOCK_THRESHOLD, LOW_STOCK_LIMIT),
        this.repository.getCustomerCount(),
        this.repository.getRecentOrders(RECENT_ORDERS_LIMIT),
        this.repository.getPaymentFailureCount(since),
      ]);

    return {
      orders: {
        total: orderCounts.total,
        pending: orderCounts.pending,
        paid: orderCounts.paid,
      },
      revenue: {
        last30Days: normalizeDecimal(revenue.total),
        orderCountLast30Days: revenue.orderCount,
      },
      lowStockProducts: lowStock.map((inventory) => ({
        variantId: inventory.variantId,
        sku: inventory.variant.sku,
        variantName: inventory.variant.name,
        quantity: inventory.quantity,
        product: inventory.variant.product,
      })),
      customers: {
        total: customerCount,
      },
      recentOrders: recentOrders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        total: normalizeDecimal(order.total),
        createdAt: order.createdAt,
        customerEmail: order.customer?.email ?? order.guestEmail ?? null,
      })),
      paymentFailures: {
        last30Days: paymentFailures,
      },
      generatedAt: new Date(),
    };
  }
}
