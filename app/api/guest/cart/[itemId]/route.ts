import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withGuestCart } from '@/lib/guest/with-guest-cart';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { CartService } from '@/services/cart.service';
import { cartItemIdSchema, cartUpdateSchema } from '@/validators/cart.validators';
import { validate, validateBody } from '@/validators/validate';

const cartService = new CartService();

function getItemId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').pop();
  return validate(cartItemIdSchema, id);
}

export const PATCH = withErrorHandling(
  withGuestCart(async (request: NextRequest, _context: unknown, guestToken) => {
    const itemId = getItemId(request);
    const data = await validateBody(cartUpdateSchema, request);
    const item = await cartService.updateGuestItem(guestToken, itemId, data);
    return ApiResponse.success(item);
  })
);

export const DELETE = withErrorHandling(
  withGuestCart(async (request: NextRequest, _context: unknown, guestToken) => {
    const itemId = getItemId(request);
    const result = await cartService.removeGuestItem(guestToken, itemId);
    return ApiResponse.success(result);
  })
);
