import { z } from 'zod';
import { uuidSchema } from '@/validators/common.validators';

/**
 * Guest access token as returned (once) by `POST /api/guest/checkout` and
 * required thereafter for any guest payment/order-lookup operation. Opaque,
 * high-entropy, `base64url`-encoded — see `crypto.randomBytes` usage in
 * `services/order.service.ts`. Never a predictable value.
 */
export const guestAccessTokenSchema = z.string().trim().min(32).max(128);

/**
 * Mirrors the physical-address fields `Address` persists for authenticated
 * customers, but is never written to the `Address` table — guest checkout
 * has no `Customer` to own an address book entry, so this is captured only
 * as an immutable snapshot on the `Order` itself.
 */
export const guestAddressSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(6).max(20),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  postalCode: z.string().trim().min(3).max(20),
  country: z.string().trim().min(1).max(100),
});

export type GuestAddressInput = z.infer<typeof guestAddressSchema>;

export const guestCheckoutSchema = z
  .object({
    email: z.string().trim().email(),
    phone: z.string().trim().min(6).max(20),
    shippingAddress: guestAddressSchema,
    billingAddress: guestAddressSchema.optional(),
    billingSameAsShipping: z.boolean().default(true),
    couponCode: z.string().trim().max(80).optional(),
  })
  .refine((value) => value.billingSameAsShipping || value.billingAddress != null, {
    message: 'billingAddress is required when billingSameAsShipping is false',
    path: ['billingAddress'],
  });

export type GuestCheckoutInput = z.infer<typeof guestCheckoutSchema>;

export const guestOrderLookupQuerySchema = z.object({
  token: guestAccessTokenSchema,
});

export const guestOrderNumberSchema = z.string().trim().min(1).max(64);

export const guestCreateRazorpayOrderSchema = z.object({
  orderId: uuidSchema,
  guestAccessToken: guestAccessTokenSchema,
});

export const guestVerifyRazorpayPaymentSchema = z.object({
  orderId: uuidSchema,
  guestAccessToken: guestAccessTokenSchema,
  razorpayOrderId: z.string().trim().min(1),
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
});

export type GuestCreateRazorpayOrderInput = z.infer<typeof guestCreateRazorpayOrderSchema>;
export type GuestVerifyRazorpayPaymentInput = z.infer<typeof guestVerifyRazorpayPaymentSchema>;
