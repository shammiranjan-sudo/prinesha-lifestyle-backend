import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CartPricingService } from "@/services/cart-pricing.service";

const cartPricingService = new CartPricingService();

function getCouponCode(request: NextRequest) {
  return request.nextUrl.pathname.split("/").pop() ?? "";
}

export const DELETE = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const couponCode = getCouponCode(request);
    void couponCode;
    const result = await cartPricingService.removeCoupon(user);
    return ApiResponse.success(result);
  }),
);
