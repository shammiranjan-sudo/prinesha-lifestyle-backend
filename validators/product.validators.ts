import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { uuidSchema } from '@/validators/common.validators';

export const productStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);

const productMetadataValueSchema: z.ZodType<Prisma.JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(productMetadataValueSchema),
    z.record(z.string(), productMetadataValueSchema),
  ])
);

export const productImageSchema = z.object({
  url: z.string().url(),
  altText: z.string().max(255).optional().nullable(),
  isPrimary: z.boolean().optional(),
  displayOrder: z.number().int().min(0).optional(),
});

export const productVariantInventorySchema = z.object({
  quantity: z.number().int().min(0).optional(),
  warehouse: z.string().max(100).optional().nullable(),
});

export const productVariantSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  sku: z.string().min(1).max(100).optional(),
  price: z.number().positive().optional(),
  weight: z.number().nonnegative().optional().nullable(),
  metadata: z.record(z.string(), productMetadataValueSchema).optional().nullable(),
  inventory: productVariantInventorySchema.optional().nullable(),
  images: z.array(productImageSchema).optional(),
});

export const productCreateSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).optional().nullable(),
  status: productStatusSchema.optional(),
  defaultPrice: z.number().positive(),
  brandId: uuidSchema,
  gstRate: z.number().nonnegative().optional().nullable(),
  hsnCode: z.string().max(50).optional().nullable(),
  taxInclusive: z.boolean().optional(),
  metaTitle: z.string().max(250).optional().nullable(),
  metaDescription: z.string().max(320).optional().nullable(),
  canonicalUrl: z.string().url().optional().nullable(),
  ogImage: z.string().url().optional().nullable(),
  categoryIds: z.array(uuidSchema).optional(),
  images: z.array(productImageSchema).optional(),
  variants: z.array(productVariantSchema).optional(),
});

export const productUpdateSchema = productCreateSchema.partial().extend({
  name: z.string().min(1).max(200).optional(),
  defaultPrice: z.number().positive().optional(),
  brandId: uuidSchema.optional(),
});

export const productQuerySchema = z.object({
  search: z.string().optional(),
  status: productStatusSchema.optional(),
  brandId: uuidSchema.optional(),
  categoryId: uuidSchema.optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  /** Admin list only — the public catalog route never sets this, so it
   * always sees `deletedAt: null`. Lets an admin find archived products in
   * order to restore them. */
  includeArchived: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(['name', 'slug', 'defaultPrice', 'createdAt', 'updatedAt']).optional(),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
});

export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type ProductQueryInput = z.infer<typeof productQuerySchema>;
