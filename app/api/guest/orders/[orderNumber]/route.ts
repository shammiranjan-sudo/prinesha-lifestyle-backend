import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit, getClientIp } from '@/lib/rate-limit';
import { ERROR_CODES } from '@/constants/error-codes.constants';
import { OrderService } from '@/services/order.service';
import {
  guestOrderLookupQuerySchema,
  guestOrderNumberSchema,
} from '@/validators/guest-checkout.validators';
import { validate, validateQuery } from '@/validators/validate';

const orderService = new OrderService();

function getOrderNumber(request: NextRequest) {
  const value = request.nextUrl.pathname.split('/').filter(Boolean).pop();
  return validate(guestOrderNumberSchema, value ? decodeURIComponent(value) : value);
}

/**
 * Secure, unauthenticated order-confirmation lookup. `orderNumber` alone is
 * not a secret (it's a predictable, sequential-looking value) — this route
 * only ever returns data when the caller also presents the correct
 * `guestAccessToken`, verified in `OrderService.getGuestOrder`. This is
 * deliberately *not* a general "list/browse orders" endpoint: it resolves
 * exactly one order per request and only with proof of ownership, so it
 * cannot be used to enumerate guest orders.
 */
export const GET = withErrorHandling(async (request: NextRequest) => {
  // Backed by shared Redis — see lib/rate-limit.ts. Guards against
  // brute-forcing the access token for a known order number.
  const ip = getClientIp(request);
  const rl = await enforceRateLimit(`guest-order-lookup:${ip}`, 30, 1000 * 60 * 60);
  if (!rl.ok) {
    return ApiResponse.error({
      status: 429,
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests',
    });
  }

  const orderNumber = getOrderNumber(request);
  const { token } = validateQuery(guestOrderLookupQuerySchema, request.nextUrl.searchParams);

  const order = await orderService.getGuestOrder(orderNumber, token);
  return ApiResponse.success(order);
});
