import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit } from '@/lib/rate-limit';
import { ERROR_CODES } from '@/constants/error-codes.constants';
import { PaymentService } from '@/services/payment.service';
import { guestVerifyRazorpayPaymentSchema } from '@/validators/guest-checkout.validators';
import { validateBody } from '@/validators/validate';

const paymentService = new PaymentService();

/**
 * Guest-owned equivalent of `POST /api/customer/payments/verify`. As with
 * the rest of this codebase's payment flow, this client-side verification
 * is a UX convenience only — the Razorpay webhook
 * (`app/api/webhooks/razorpay`) remains the authoritative, server-to-server
 * source of truth for both authenticated and guest orders alike.
 */
export const POST = withErrorHandling(async (request: NextRequest) => {
  // In-memory, per-instance only — see lib/rate-limit.ts. Not a substitute
  // for distributed rate limiting in a multi-instance deployment.
  const ip =
    request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'unknown';
  const rl = enforceRateLimit(`guest-payment-verify:${ip}`, 20, 1000 * 60 * 60);
  if (!rl.ok) {
    return ApiResponse.error({
      status: 429,
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests',
    });
  }

  const data = await validateBody(guestVerifyRazorpayPaymentSchema, request);
  const result = await paymentService.verifyPayment(
    { type: 'guest', guestAccessToken: data.guestAccessToken },
    data
  );
  return ApiResponse.success(result);
});
