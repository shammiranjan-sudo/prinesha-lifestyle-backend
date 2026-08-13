import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CartService } from "@/services/cart.service";
import { cartItemIdSchema, cartUpdateSchema } from "@/validators/cart.validators";
import { validate, validateBody } from "@/validators/validate";

const cartService = new CartService();

function getItemId(request: NextRequest) {
  const id = request.nextUrl.pathname.split("/").pop();
  return validate(cartItemIdSchema, id);
}

export const PATCH = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const itemId = getItemId(request);
    const data = await validateBody(cartUpdateSchema, request);
    const item = await cartService.updateItem(user, itemId, data);
    return ApiResponse.success(item);
  }),
);

export const DELETE = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const itemId = getItemId(request);
    const result = await cartService.removeItem(user, itemId);
    return ApiResponse.success(result);
  }),
);
