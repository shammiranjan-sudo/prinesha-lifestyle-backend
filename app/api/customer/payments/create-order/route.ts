import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withAuthGuard } from '@/lib/auth/rbac';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { PaymentService } from '@/services/payment.service';
import { createRazorpayOrderSchema } from '@/validators/payment.validators';
import { validateBody } from '@/validators/validate';

const paymentService = new PaymentService();

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(createRazorpayOrderSchema, request);
    const result = await paymentService.createRazorpayOrder({ type: 'customer', user }, data);
    return ApiResponse.created(result);
  })
);
