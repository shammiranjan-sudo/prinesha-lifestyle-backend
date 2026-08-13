import { z } from 'zod';
import { paginationQuerySchema } from '@/validators/common.validators';

const shipmentStatusValues = [
  'PENDING',
  'PACKED',
  'SHIPPED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RETURN_REQUESTED',
  'RETURNED',
  'RETURNED_TO_SENDER',
  'CANCELED',
  'FAILED',
] as const;

export const shipmentQuerySchema = paginationQuerySchema.extend({
  status: z.enum(shipmentStatusValues).optional(),
});

/**
 * All fields optional (a partial update) — an admin typically fills these
 * in incrementally as real-world shipping progresses (carrier booked, then
 * tracking number issued, then status updates arrive). No carrier API
 * integration exists anywhere in this codebase: every field here is
 * admin-entered metadata, not data fetched from a shipping provider.
 */
export const adminShipmentUpdateSchema = z.object({
  shipmentStatus: z.enum(shipmentStatusValues).optional(),
  trackingNumber: z.string().trim().max(100).optional().nullable(),
  trackingUrl: z.string().trim().url().max(500).optional().nullable(),
  carrier: z.string().trim().max(100).optional().nullable(),
  awb: z.string().trim().max(100).optional().nullable(),
  shippingMethod: z.string().trim().max(100).optional().nullable(),
  estimatedDeliveryDate: z.coerce.date().optional().nullable(),
});

export type ShipmentQueryInput = z.infer<typeof shipmentQuerySchema>;
export type AdminShipmentUpdateInput = z.infer<typeof adminShipmentUpdateSchema>;
