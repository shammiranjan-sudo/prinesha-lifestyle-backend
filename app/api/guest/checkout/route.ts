import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withGuestCart } from '@/lib/guest/with-guest-cart';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit } from '@/lib/rate-limit';
import { ERROR_CODES } from '@/constants/error-codes.constants';
import { OrderService } from '@/services/order.service';
import { guestCheckoutSchema } from '@/validators/guest-checkout.validators';
import { validateBody } from '@/validators/validate';
import { sendEmail } from '@/emails/mailer';
import { appConfig } from '@/config/app.config';
import { createLogger } from '@/lib/logger';

const orderService = new OrderService();
const log = createLogger('api:guest-checkout');

export const POST = withErrorHandling(
  withGuestCart(async (request: NextRequest, _context: unknown, guestToken) => {
    // In-memory, per-instance only — see lib/rate-limit.ts. This is a basic
    // abuse deterrent, not production-grade distributed rate limiting; a
    // real deployment behind multiple instances needs a shared store
    // (e.g. Redis) for this to hold under load.
    const ip =
      request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'unknown';
    const rl = enforceRateLimit(`guest-checkout:${ip}`, 10, 1000 * 60 * 60);
    if (!rl.ok) {
      return ApiResponse.error({
        status: 429,
        code: ERROR_CODES.RATE_LIMITED,
        message: 'Too many checkout attempts',
      });
    }

    const data = await validateBody(guestCheckoutSchema, request);
    const order = await orderService.createGuestOrder(guestToken, data);

    const confirmationLink = `${appConfig.app.url}/order-confirmation?orderNumber=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.guestAccessToken)}`;

    try {
      await sendEmail({
        to: data.email,
        subject: `Order confirmed — ${order.orderNumber}`,
        html: `<p>Thanks for your order! Your order number is <strong>${order.orderNumber}</strong>.</p><p><a href="${confirmationLink}">View your order</a></p>`,
      });
    } catch (error) {
      // Order creation already succeeded and must not be rolled back for a
      // notification failure — the guest still gets the token/link back in
      // this response body either way.
      log.error({ err: error, orderId: order.id }, 'Guest order confirmation email failed to send');
    }

    return ApiResponse.created(order);
  })
);
