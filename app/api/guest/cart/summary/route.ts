import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withGuestCart } from '@/lib/guest/with-guest-cart';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { CartPricingService } from '@/services/cart-pricing.service';

const cartPricingService = new CartPricingService();

export const GET = withErrorHandling(
  withGuestCart(async (_request: NextRequest, _context: unknown, guestToken) => {
    const result = await cartPricingService.getGuestSummary(guestToken);
    return ApiResponse.success(result);
  })
);
