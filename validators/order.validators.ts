import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '@/validators/common.validators';

const orderStatusValues = [
  'PENDING',
  'PROCESSING',
  'CONFIRMED',
  'PAID',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'FAILED',
  'REFUNDED',
  'RETURNED',
] as const;

export const orderCreateSchema = z.object({
  shippingAddressId: uuidSchema,
  billingAddressId: uuidSchema,
  couponCode: z.string().trim().max(80).optional(),
});

export const orderQuerySchema = paginationQuerySchema;

const paymentStatusValues = [
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'COMPLETED',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUND_PENDING',
  'REFUNDED',
  'EXPIRED',
  'REQUIRES_ACTION',
] as const;

/** Admin order list gets its own schema (rather than extending
 * `orderQuerySchema`, which the customer route also uses) so filter
 * additions here can never change customer-facing behavior. */
export const adminOrderQuerySchema = paginationQuerySchema.extend({
  status: z.enum(orderStatusValues).optional(),
  paymentStatus: z.enum(paymentStatusValues).optional(),
  /** Matches against order number or customer email. */
  search: z.string().trim().min(1).max(200).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
});

export const adminOrderStatusUpdateSchema = z.object({
  status: z.enum(orderStatusValues),
  reason: z.string().trim().max(500).optional(),
});

export type OrderCreateInput = z.infer<typeof orderCreateSchema>;
export type OrderQueryInput = z.infer<typeof orderQuerySchema>;
export type AdminOrderQueryInput = z.infer<typeof adminOrderQuerySchema>;
export type AdminOrderStatusUpdateInput = z.infer<typeof adminOrderStatusUpdateSchema>;
