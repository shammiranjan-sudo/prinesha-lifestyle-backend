import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { ReviewService } from '@/services/review.service';
import { reviewIdSchema, reviewModerateSchema } from '@/validators/review.validators';
import { validate, validateBody } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const reviewService = new ReviewService();

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const id = validate(
      reviewIdSchema,
      request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0]
    );
    const data = await validateBody(reviewModerateSchema, request);
    const review = await reviewService.moderateReview(user, id, data);
    return ApiResponse.success(review);
  })
);
