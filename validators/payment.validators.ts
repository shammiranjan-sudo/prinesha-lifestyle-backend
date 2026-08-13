import { z } from "zod";
import { uuidSchema } from "@/validators/common.validators";

export const createRazorpayOrderSchema = z.object({
  orderId: uuidSchema,
});

export const verifyRazorpayPaymentSchema = z.object({
  orderId: uuidSchema,
  razorpayOrderId: z.string().trim().min(1),
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
});

export type CreateRazorpayOrderInput = z.infer<typeof createRazorpayOrderSchema>;
export type VerifyRazorpayPaymentInput = z.infer<typeof verifyRazorpayPaymentSchema>;
