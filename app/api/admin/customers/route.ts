import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { AdminCustomerService } from '@/services/admin-customer.service';
import { adminCustomerQuerySchema } from '@/validators/admin-customer.validators';
import { validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const adminCustomerService = new AdminCustomerService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const query = validateQuery(adminCustomerQuerySchema, request.nextUrl.searchParams);
    const result = await adminCustomerService.listCustomers(user, query);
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
