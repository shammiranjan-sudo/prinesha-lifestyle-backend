import { z } from "zod";

export const cartCouponApplySchema = z.object({
  code: z.string().trim().min(1).max(100),
});

export type CartCouponApplyInput = z.infer<typeof cartCouponApplySchema>;
