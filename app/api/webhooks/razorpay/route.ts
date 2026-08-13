import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { PaymentService } from '@/services/payment.service';
import { ERROR_CODES } from '@/constants/error-codes.constants';

const paymentService = new PaymentService();

function errorCodeFor(status: number) {
  if (status === 401) return ERROR_CODES.UNAUTHORIZED;
  if (status === 503) return ERROR_CODES.SERVICE_UNAVAILABLE;
  if (status === 500) return ERROR_CODES.INTERNAL_ERROR;
  return ERROR_CODES.VALIDATION_ERROR;
}

/**
 * Razorpay webhook receiver — the authoritative, server-to-server source of
 * truth for payment/order state (see `PaymentService.processRazorpayWebhook`
 * and `PaymentService.reconcileFromWebhook`). Client-side verification via
 * `POST /api/customer/payments/verify` remains supported for immediate UX
 * feedback, but is never the sole source of truth: this route is the only
 * path guaranteed to fire even if the customer's browser never calls back.
 *
 * Deliberately unauthenticated by session/RBAC — Razorpay is not a signed-in
 * user. Authenticity instead comes from verifying the HMAC-SHA256 signature
 * (`X-Razorpay-Signature`, keyed by `RAZORPAY_WEBHOOK_SECRET`) against the
 * exact raw request body, which is why the body is read as text and never
 * parsed before that check.
 *
 * All business logic — signature verification, envelope validation, event
 * persistence/idempotency, and payment/order reconciliation — lives in
 * `PaymentService`. This handler only shuttles the raw body/headers in and
 * translates the returned outcome into an HTTP response; it never logs the
 * raw body, parsed payload, or the webhook secret itself.
 */
export const POST = withErrorHandling(async (request: NextRequest) => {
  const rawBody = await request.text();
  const signatureHeader = request.headers.get('x-razorpay-signature');
  const eventIdHeader = request.headers.get('x-razorpay-event-id');

  const result = await paymentService.processRazorpayWebhook({
    rawBody,
    signatureHeader,
    eventIdHeader,
  });

  if (result.httpStatus >= 400) {
    return ApiResponse.error({
      status: result.httpStatus,
      code: errorCodeFor(result.httpStatus),
      message: `Razorpay webhook ${result.outcome}`,
    });
  }

  return ApiResponse.success({ outcome: result.outcome }, { status: result.httpStatus });
});
