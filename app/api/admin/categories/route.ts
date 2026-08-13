import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { CategoryService } from '@/services/category.service';
import { categoryCreateSchema, categoryQuerySchema } from '@/validators/category.validators';
import { validateBody, validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const categoryService = new CategoryService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest) => {
    const query = validateQuery(categoryQuerySchema, request.nextUrl.searchParams);
    const result = await categoryService.listCategories(query);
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
    const data = await validateBody(categoryCreateSchema, request);
    const created = await categoryService.createCategory(user, data);
    return ApiResponse.created(created);
  })
);
