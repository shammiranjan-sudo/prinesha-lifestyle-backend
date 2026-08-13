import { ROLES } from '@/constants';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { ApiResponse } from '@/lib/http/api-response';
import { ProductService } from '@/services/product.service';
import { validate } from '@/validators/validate';
import { uuidSchema } from '@/validators/common.validators';
import type { NextRequest } from 'next/server';

const productService = new ProductService();

export const POST = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
    validate(uuidSchema, id);
    const restored = await productService.restoreProduct(user, { id });
    return ApiResponse.success(restored);
  })
);
