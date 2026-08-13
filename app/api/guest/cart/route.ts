import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withGuestCart } from '@/lib/guest/with-guest-cart';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { CartService } from '@/services/cart.service';
import { cartAddSchema } from '@/validators/cart.validators';
import { validateBody } from '@/validators/validate';

const cartService = new CartService();

export const GET = withErrorHandling(
  withGuestCart(async (_request: NextRequest, _context: unknown, guestToken) => {
    const cart = await cartService.getGuestCart(guestToken);
    return ApiResponse.success(cart);
  })
);

export const POST = withErrorHandling(
  withGuestCart(async (request: NextRequest, _context: unknown, guestToken) => {
    const data = await validateBody(cartAddSchema, request);
    const item = await cartService.addGuestItem(guestToken, data);
    return ApiResponse.created(item);
  })
);

export const DELETE = withErrorHandling(
  withGuestCart(async (_request: NextRequest, _context: unknown, guestToken) => {
    const result = await cartService.clearGuestCart(guestToken);
    return ApiResponse.success(result);
  })
);
