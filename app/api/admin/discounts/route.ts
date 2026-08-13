import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { DiscountService } from '@/services/discount.service';
import { discountCreateSchema, discountQuerySchema } from '@/validators/discount.validators';
import { validateBody, validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const discountService = new DiscountService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest) => {
    const query = validateQuery(discountQuerySchema, request.nextUrl.searchParams);
    const result = await discountService.listDiscounts(query);
    return ApiResponse.success(result.items, {
      status: 200,
      meta: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / result.pageSize)),
      },
    });
  })
);

export const POST = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(discountCreateSchema, request);
    const created = await discountService.createDiscount(user, data);
    return ApiResponse.created(created);
  })
);
