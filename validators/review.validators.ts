import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '@/validators/common.validators';

export const reviewQuerySchema = paginationQuerySchema.extend({
  published: z.coerce.boolean().optional(),
  productId: uuidSchema.optional(),
  search: z.string().trim().min(1).max(200).optional(),
});

/**
 * `Review` has a single `published` boolean, no distinct "rejected" state —
 * approve/reject both just flip it. `hide` soft-deletes (`deletedAt`) rather
 * than hard-deleting, preserving review history per this phase's explicit
 * requirement.
 */
export const reviewModerateSchema = z.object({
  action: z.enum(['approve', 'reject', 'hide']),
  adminReply: z.string().trim().max(2000).optional(),
});

export const reviewIdSchema = uuidSchema;

export type ReviewQueryInput = z.infer<typeof reviewQuerySchema>;
export type ReviewModerateInput = z.infer<typeof reviewModerateSchema>;
