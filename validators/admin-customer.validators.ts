import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '@/validators/common.validators';

export const adminCustomerQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(200).optional(),
  /** Admin list defaults to active (non-soft-deleted) customers; pass
   * `true` to also see deactivated ones. */
  includeInactive: z.coerce.boolean().optional(),
});

export const adminCustomerStatusUpdateSchema = z.object({
  isActive: z.boolean(),
});

export const adminCustomerIdSchema = uuidSchema;

export type AdminCustomerQueryInput = z.infer<typeof adminCustomerQuerySchema>;
export type AdminCustomerStatusUpdateInput = z.infer<typeof adminCustomerStatusUpdateSchema>;
