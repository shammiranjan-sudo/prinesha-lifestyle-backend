import { ROLES } from "@/constants";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { withRoleGuard } from "@/lib/auth/rbac";
import { ApiResponse } from "@/lib/http/api-response";
import { ProductService } from "@/services/product.service";
import { productUpdateSchema } from "@/validators/product.validators";
import { validate, validateBody } from "@/validators/validate";
import { uuidSchema } from "@/validators/common.validators";
import type { NextRequest } from "next/server";

const productService = new ProductService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest) => {
    const id = request.nextUrl.pathname.split("/").pop();
    validate(uuidSchema, id);
    const product = await productService.getProduct({ id });
    return ApiResponse.success(product);
  }),
);

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = request.nextUrl.pathname.split("/").pop();
    validate(uuidSchema, id);
    const data = await validateBody(productUpdateSchema, request);
    const updated = await productService.updateProduct(user, { id }, data);
    return ApiResponse.success(updated);
  }),
);

export const DELETE = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = request.nextUrl.pathname.split("/").pop();
    validate(uuidSchema, id);
    const deleted = await productService.deleteProduct(user, { id });
    return ApiResponse.success(deleted);
  }),
);
