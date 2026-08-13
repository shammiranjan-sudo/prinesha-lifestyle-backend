import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { DiscountService } from '@/services/discount.service';
import { discountIdSchema } from '@/validators/discount.validators';
import { validate } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const discountService = new DiscountService();

export const POST = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = validate(
      discountIdSchema,
      request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0]
    );
    const activated = await discountService.activateDiscount(user, { id });
    return ApiResponse.success(activated);
  })
);
