import { ROLES } from "@/constants";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { withRoleGuard } from "@/lib/auth/rbac";
import { ProductService } from "@/services/product.service";
import { productCreateSchema, productQuerySchema } from "@/validators/product.validators";
import { validateBody, validateQuery } from "@/validators/validate";
import type { NextRequest } from "next/server";

const productService = new ProductService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest) => {
    const query = validateQuery(productQuerySchema, request.nextUrl.searchParams);
    const result = await productService.listProducts(query);
    return ApiResponse.success(result.items, {
      status: 200,
      meta: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / result.pageSize),
      },
    });
  }),
);

export const POST = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(productCreateSchema, request);
    const created = await productService.createProduct(user, data);
    return ApiResponse.created(created);
  }),
);
