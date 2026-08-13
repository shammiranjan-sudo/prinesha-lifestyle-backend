import { z } from "zod";
import { uuidSchema } from "@/validators/common.validators";

export const cartQuantitySchema = z.number().int().min(1).max(100);
export const cartVariantIdSchema = uuidSchema;

export const cartAddSchema = z.object({
  variantId: cartVariantIdSchema,
  quantity: cartQuantitySchema.default(1),
});

export const cartUpdateSchema = z.object({
  quantity: cartQuantitySchema,
});

export const cartItemIdSchema = uuidSchema;

export type CartAddInput = z.infer<typeof cartAddSchema>;
export type CartUpdateInput = z.infer<typeof cartUpdateSchema>;
