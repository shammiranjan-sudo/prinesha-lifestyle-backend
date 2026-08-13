import { z } from "zod";
import { paginationQuerySchema, uuidSchema } from "@/validators/common.validators";

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const csvValuesSchema = z
  .string()
  .trim()
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .refine((value) => value.length > 0, { message: "At least one value is required" });

export const catalogAvailabilitySchema = z.enum(["in_stock", "out_of_stock"]);

export const productCatalogListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(200).optional(),
  category: csvValuesSchema.optional(),
  brand: csvValuesSchema.optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  availability: catalogAvailabilitySchema.optional(),
  sortBy: z.enum(["name", "defaultPrice", "createdAt", "updatedAt"]).optional(),
  sortDirection: z.enum(["asc", "desc"]).default("desc"),
});

export const productCatalogDetailQuerySchema = z.object({
  variantId: uuidSchema.optional(),
});

export const productCatalogSlugParamSchema = slugSchema;

export const productCatalogRelatedQuerySchema = paginationQuerySchema.extend({
  availability: catalogAvailabilitySchema.optional(),
});

export type ProductCatalogListQueryInput = z.infer<typeof productCatalogListQuerySchema>;
export type ProductCatalogDetailQueryInput = z.infer<typeof productCatalogDetailQuerySchema>;
export type ProductCatalogRelatedQueryInput = z.infer<typeof productCatalogRelatedQuerySchema>;
