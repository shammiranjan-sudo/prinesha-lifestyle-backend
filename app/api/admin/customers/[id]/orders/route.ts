import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { OrderService } from '@/services/order.service';
import { adminCustomerIdSchema } from '@/validators/admin-customer.validators';
import { orderQuerySchema } from '@/validators/order.validators';
import { validate, validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const orderService = new OrderService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const customerId = validate(
      adminCustomerIdSchema,
      request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0]
    );
    const query = validateQuery(orderQuerySchema, request.nextUrl.searchParams);
    const result = await orderService.listOrdersForCustomerAdmin(user, customerId, query);
    return ApiResponse.success(result.items, {
      status: 200,
      meta: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    });
  })
);
