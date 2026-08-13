import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { CategoryService } from '@/services/category.service';
import { categoryIdSchema } from '@/validators/category.validators';
import { validate } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const categoryService = new CategoryService();

export const POST = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = validate(
      categoryIdSchema,
      request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0]
    );
    const activated = await categoryService.activateCategory(user, { id });
    return ApiResponse.success(activated);
  })
);
