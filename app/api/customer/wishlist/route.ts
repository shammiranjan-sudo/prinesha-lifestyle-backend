import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { WishlistService } from "@/services/wishlist.service";
import { wishlistAddSchema, wishlistListQuerySchema } from "@/validators/wishlist.validators";
import { validateBody, validateQuery } from "@/validators/validate";

const wishlistService = new WishlistService();

export const GET = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const query = validateQuery(wishlistListQuerySchema, request.nextUrl.searchParams);
    const result = await wishlistService.listWishlist(user, query);
    return ApiResponse.success(result.items, { meta: { ...result.meta } });
  }),
);

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(wishlistAddSchema, request);
    const item = await wishlistService.addProduct(user, data);
    return ApiResponse.created(item);
  }),
);
