import { z } from "zod";
import { paginationQuerySchema, uuidSchema } from "@/validators/common.validators";

export const wishlistAddSchema = z.object({
  productId: uuidSchema,
});

export const wishlistProductIdSchema = uuidSchema;

export const wishlistListQuerySchema = paginationQuerySchema;

export type WishlistAddInput = z.infer<typeof wishlistAddSchema>;
export type WishlistListQueryInput = z.infer<typeof wishlistListQuerySchema>;
