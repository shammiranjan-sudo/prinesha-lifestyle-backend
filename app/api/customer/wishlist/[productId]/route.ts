import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { WishlistService } from "@/services/wishlist.service";
import { wishlistProductIdSchema } from "@/validators/wishlist.validators";
import { validate } from "@/validators/validate";

const wishlistService = new WishlistService();

function getProductId(request: NextRequest) {
  const id = request.nextUrl.pathname.split("/").pop();
  return validate(wishlistProductIdSchema, id);
}

export const DELETE = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const productId = getProductId(request);
    const result = await wishlistService.removeProduct(user, productId);
    return ApiResponse.success(result);
  }),
);
