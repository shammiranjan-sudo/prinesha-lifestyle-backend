import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit, getClientIp } from '@/lib/rate-limit';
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
  // Backed by shared Redis — see lib/rate-limit.ts.
  const ip = getClientIp(request);
  const rl = await enforceRateLimit(`guest-payment-verify:${ip}`, 20, 1000 * 60 * 60);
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
