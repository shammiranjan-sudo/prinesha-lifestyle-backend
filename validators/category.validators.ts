import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '@/validators/common.validators';

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(150),
  slug: z.string().trim().min(1).max(150).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  metaTitle: z.string().trim().max(250).optional().nullable(),
  metaDescription: z.string().trim().max(320).optional().nullable(),
  canonicalUrl: z.string().trim().url().optional().nullable(),
  ogImage: z.string().trim().url().optional().nullable(),
});

export const categoryUpdateSchema = categoryCreateSchema.partial();

export const categoryQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(200).optional(),
  /** Admin views default to active-only (`deletedAt: null`), matching the
   * public catalog; pass `true` to also see deactivated categories. */
  includeInactive: z.coerce.boolean().optional(),
});

export const categoryIdSchema = uuidSchema;

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;
export type CategoryQueryInput = z.infer<typeof categoryQuerySchema>;
