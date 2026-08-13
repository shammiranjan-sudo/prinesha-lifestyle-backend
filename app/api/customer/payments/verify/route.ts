import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withAuthGuard } from '@/lib/auth/rbac';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { PaymentService } from '@/services/payment.service';
import { verifyRazorpayPaymentSchema } from '@/validators/payment.validators';
import { validateBody } from '@/validators/validate';

const paymentService = new PaymentService();

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(verifyRazorpayPaymentSchema, request);
    const result = await paymentService.verifyPayment({ type: 'customer', user }, data);
    return ApiResponse.success(result);
  })
);
