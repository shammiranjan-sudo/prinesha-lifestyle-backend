import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { CategoryService } from '@/services/category.service';
import { categoryIdSchema, categoryUpdateSchema } from '@/validators/category.validators';
import { validate, validateBody } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const categoryService = new CategoryService();

function getId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').filter(Boolean).pop();
  return validate(categoryIdSchema, id);
}

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest) => {
    const id = getId(request);
    const category = await categoryService.getCategory({ id });
    return ApiResponse.success(category);
  })
);

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = getId(request);
    const data = await validateBody(categoryUpdateSchema, request);
    const updated = await categoryService.updateCategory(user, { id }, data);
    return ApiResponse.success(updated);
  })
);

/** Deactivates the category (soft delete) — see `CategoryService.deactivateCategory`. */
export const DELETE = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = getId(request);
    const deactivated = await categoryService.deactivateCategory(user, { id });
    return ApiResponse.success(deactivated);
  })
);
