import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { AdminCustomerService } from '@/services/admin-customer.service';
import {
  adminCustomerIdSchema,
  adminCustomerStatusUpdateSchema,
} from '@/validators/admin-customer.validators';
import { validate, validateBody } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const adminCustomerService = new AdminCustomerService();

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = validate(
      adminCustomerIdSchema,
      request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0]
    );
    const data = await validateBody(adminCustomerStatusUpdateSchema, request);
    const customer = await adminCustomerService.setCustomerStatus(user, id, data.isActive);
    return ApiResponse.success(customer);
  })
);
