import { OrderStatus } from '@prisma/client';

/**
 * Order fulfillment state machine.
 *
 * `PENDING` is the only entry state (set once, at order creation — never a
 * valid transition target) and `PAID` is deliberately absent from every
 * transition list here: it is payment-reconciliation-owned
 * (`PaymentService.verifyPayment` / `reconcileFromWebhook`, the client-verify
 * and Razorpay-webhook paths), never admin-assignable. An admin marking an
 * order "paid" by fiat — bypassing the audited payment flow entirely — is
 * exactly what this state machine exists to prevent; see
 * `ADMIN_ASSIGNABLE_ORDER_STATUSES` and `OrderService.updateAdminOrderStatus`.
 *
 * `CANCELLED`, `FAILED`, and `REFUNDED` are terminal (no outgoing
 * transitions). `RETURNED` can still resolve to `REFUNDED`.
 */
export const ORDER_STATUS_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  [OrderStatus.PENDING]: [
    OrderStatus.PROCESSING,
    OrderStatus.CONFIRMED,
    OrderStatus.CANCELLED,
    OrderStatus.FAILED,
  ],
  [OrderStatus.PROCESSING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED, OrderStatus.FAILED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PACKED, OrderStatus.CANCELLED, OrderStatus.FAILED],
  [OrderStatus.PAID]: [OrderStatus.PACKED, OrderStatus.CANCELLED, OrderStatus.REFUNDED],
  [OrderStatus.PACKED]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED, OrderStatus.RETURNED],
  [OrderStatus.DELIVERED]: [OrderStatus.COMPLETED, OrderStatus.RETURNED],
  [OrderStatus.COMPLETED]: [OrderStatus.RETURNED],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.FAILED]: [],
  [OrderStatus.REFUNDED]: [],
  [OrderStatus.RETURNED]: [OrderStatus.REFUNDED],
};

/**
 * Statuses an admin may set directly via `PATCH /api/admin/orders/[id]/status`.
 * Excludes `PENDING` (initial-only, never a transition target) and `PAID`
 * (payment-reconciliation-owned — see module doc above).
 */
export const ADMIN_ASSIGNABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PROCESSING,
  OrderStatus.CONFIRMED,
  OrderStatus.PACKED,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.COMPLETED,
  OrderStatus.CANCELLED,
  OrderStatus.FAILED,
  OrderStatus.REFUNDED,
  OrderStatus.RETURNED,
];

/** Order statuses that mean reserved inventory should be released back to
 * stock — the order will not be fulfilled. */
export const INVENTORY_RELEASING_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.FAILED,
];

export function isValidOrderStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}
