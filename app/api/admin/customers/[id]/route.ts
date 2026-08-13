import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { AdminCustomerService } from '@/services/admin-customer.service';
import { adminCustomerIdSchema } from '@/validators/admin-customer.validators';
import { validate } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const adminCustomerService = new AdminCustomerService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = validate(
      adminCustomerIdSchema,
      request.nextUrl.pathname.split('/').filter(Boolean).pop()
    );
    const customer = await adminCustomerService.getCustomer(user, id);
    return ApiResponse.success(customer);
  })
);
