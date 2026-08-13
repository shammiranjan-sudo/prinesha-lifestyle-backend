import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withGuestCart } from '@/lib/guest/with-guest-cart';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { CartPricingService } from '@/services/cart-pricing.service';
import { cartCouponApplySchema } from '@/validators/cart-pricing.validators';
import { validateBody } from '@/validators/validate';

const cartPricingService = new CartPricingService();

export const POST = withErrorHandling(
  withGuestCart(async (request: NextRequest, _context: unknown, guestToken) => {
    const data = await validateBody(cartCouponApplySchema, request);
    const result = await cartPricingService.applyGuestCoupon(guestToken, data);
    return ApiResponse.success(result);
  })
);

export const DELETE = withErrorHandling(
  withGuestCart(async (_request: NextRequest, _context: unknown, guestToken) => {
    const result = await cartPricingService.removeGuestCoupon(guestToken);
    return ApiResponse.success(result);
  })
);
