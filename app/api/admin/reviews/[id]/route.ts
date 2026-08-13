import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { ReviewService } from '@/services/review.service';
import { reviewIdSchema } from '@/validators/review.validators';
import { validate } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const reviewService = new ReviewService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = validate(reviewIdSchema, request.nextUrl.pathname.split('/').filter(Boolean).pop());
    const review = await reviewService.getReview(user, id);
    return ApiResponse.success(review);
  })
);
