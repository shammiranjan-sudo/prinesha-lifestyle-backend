import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CartPricingService } from "@/services/cart-pricing.service";

const cartPricingService = new CartPricingService();

export const GET = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const result = await cartPricingService.getSummary(user);
    return ApiResponse.success(result);
  }),
);
