import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CartService } from "@/services/cart.service";
import { cartAddSchema } from "@/validators/cart.validators";
import { validateBody } from "@/validators/validate";

const cartService = new CartService();

export const GET = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const cart = await cartService.getCart(user);
    return ApiResponse.success(cart);
  }),
);

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(cartAddSchema, request);
    const item = await cartService.addItem(user, data);
    return ApiResponse.created(item);
  }),
);

export const DELETE = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const result = await cartService.clearCart(user);
    return ApiResponse.success(result);
  }),
);
