import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { DiscountService } from '@/services/discount.service';
import { discountIdSchema, discountUpdateSchema } from '@/validators/discount.validators';
import { validate, validateBody } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const discountService = new DiscountService();

function getId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').filter(Boolean).pop();
  return validate(discountIdSchema, id);
}

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest) => {
    const id = getId(request);
    const discount = await discountService.getDiscount({ id });
    return ApiResponse.success(discount);
  })
);

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = getId(request);
    const data = await validateBody(discountUpdateSchema, request);
    const updated = await discountService.updateDiscount(user, { id }, data);
    return ApiResponse.success(updated);
  })
);

/** Deactivates the discount (`active: false`) — see `DiscountService.deactivateDiscount`. */
export const DELETE = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = getId(request);
    const deactivated = await discountService.deactivateDiscount(user, { id });
    return ApiResponse.success(deactivated);
  })
);
