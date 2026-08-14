import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withAuthGuard } from '@/lib/auth/rbac';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit } from '@/lib/rate-limit';
import { PaymentService } from '@/services/payment.service';
import { createRazorpayOrderSchema } from '@/validators/payment.validators';
import { validateBody } from '@/validators/validate';
import { ERROR_CODES } from '@/constants/error-codes.constants';

const paymentService = new PaymentService();

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    // Account-scoped, consistent with the guest equivalent's IP-scoped
    // limit at the same 20/hour — see lib/rate-limit.ts.
    const rl = await enforceRateLimit(`customer-payment-create:${user.id}`, 20, 1000 * 60 * 60);
    if (!rl.ok) {
      return ApiResponse.error({
        status: 429,
        code: ERROR_CODES.RATE_LIMITED,
        message: 'Too many requests',
      });
    }

    const data = await validateBody(createRazorpayOrderSchema, request);
    const result = await paymentService.createRazorpayOrder({ type: 'customer', user }, data);
    return ApiResponse.created(result);
  })
);
