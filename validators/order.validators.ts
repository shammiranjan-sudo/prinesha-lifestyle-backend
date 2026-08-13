import { z } from "zod";
import { paginationQuerySchema, uuidSchema } from "@/validators/common.validators";

const orderStatusValues = [
  "PENDING",
  "PROCESSING",
  "CONFIRMED",
  "PAID",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "COMPLETED",
  "CANCELED",
  "CANCELLED",
  "FAILED",
  "REFUNDED",
  "RETURNED",
] as const;

export const orderCreateSchema = z.object({
  shippingAddressId: uuidSchema,
  billingAddressId: uuidSchema,
  couponCode: z.string().trim().max(80).optional(),
});

export const orderQuerySchema = paginationQuerySchema;

export const adminOrderStatusUpdateSchema = z.object({
  status: z.enum(orderStatusValues),
});

export type OrderCreateInput = z.infer<typeof orderCreateSchema>;
export type OrderQueryInput = z.infer<typeof orderQuerySchema>;
export type AdminOrderStatusUpdateInput = z.infer<typeof adminOrderStatusUpdateSchema>;
