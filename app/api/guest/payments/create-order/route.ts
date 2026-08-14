import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit, getClientIp } from '@/lib/rate-limit';
import { ERROR_CODES } from '@/constants/error-codes.constants';
import { PaymentService } from '@/services/payment.service';
import { guestCreateRazorpayOrderSchema } from '@/validators/guest-checkout.validators';
import { validateBody } from '@/validators/validate';

const paymentService = new PaymentService();

/**
 * Guest-owned equivalent of `POST /api/customer/payments/create-order`.
 * Deliberately unauthenticated by session — ownership is instead proven by
 * `guestAccessToken` in the body (the same secret returned once by
 * `POST /api/guest/checkout`), verified inside
 * `PaymentService.resolveOwnedOrder`. From there this is the exact same
 * Razorpay order-creation code path the authenticated flow uses.
 */
export const POST = withErrorHandling(async (request: NextRequest) => {
  // Backed by shared Redis — see lib/rate-limit.ts.
  const ip = getClientIp(request);
  const rl = await enforceRateLimit(`guest-payment-create:${ip}`, 20, 1000 * 60 * 60);
  if (!rl.ok) {
    return ApiResponse.error({
      status: 429,
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests',
    });
  }

  const data = await validateBody(guestCreateRazorpayOrderSchema, request);
  const result = await paymentService.createRazorpayOrder(
    { type: 'guest', guestAccessToken: data.guestAccessToken },
    data
  );
  return ApiResponse.created(result);
});
