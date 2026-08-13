import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '@/validators/common.validators';

export const inventoryQuerySchema = paginationQuerySchema.extend({
  /** Only return variants at or below this on-hand quantity — "low stock" view. */
  lowStockThreshold: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().min(1).max(200).optional(),
});

/**
 * Admin-manual adjustment types only — deliberately excludes `RESERVATION`
 * and `RELEASE` (order-lifecycle-owned, written by
 * `OrderRepository.reserveInventory`/`releaseInventoryForOrder`) and `SALE`
 * (no code path writes this yet). An admin adjusts stock for reasons the
 * order flow doesn't cover: physical stock take, receiving a purchase order,
 * damage/loss, or a manual correction.
 */
const inventoryAdjustmentTypeValues = [
  'PURCHASE',
  'RESTOCK',
  'ADJUSTMENT',
  'CANCELLATION',
  'RETURN',
] as const;

export const inventoryAdjustSchema = z.object({
  type: z.enum(inventoryAdjustmentTypeValues),
  /** Positive to add stock (restock/purchase/return), negative to remove it
   * (damage, shrinkage, correction). Never zero — that wouldn't be an
   * adjustment. */
  quantityDelta: z
    .number()
    .int()
    .refine((value) => value !== 0, 'quantityDelta must not be zero'),
  reason: z.string().trim().min(1).max(500),
});

export const inventoryVariantIdSchema = uuidSchema;

export type InventoryQueryInput = z.infer<typeof inventoryQuerySchema>;
export type InventoryAdjustInput = z.infer<typeof inventoryAdjustSchema>;
