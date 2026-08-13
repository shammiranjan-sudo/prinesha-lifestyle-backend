import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CartPricingService } from "@/services/cart-pricing.service";
import { cartCouponApplySchema } from "@/validators/cart-pricing.validators";
import { validateBody } from "@/validators/validate";

const cartPricingService = new CartPricingService();

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(cartCouponApplySchema, request);
    const result = await cartPricingService.applyCoupon(user, data);
    return ApiResponse.success(result);
  }),
);

export const DELETE = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const result = await cartPricingService.removeCoupon(user);
    return ApiResponse.success(result);
  }),
);
