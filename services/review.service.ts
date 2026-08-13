import { ROLES } from '@/constants';
import { ForbiddenError, NotFoundError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { ReviewRepository } from '@/repositories/review.repository';
import type { AuthenticatedUser } from '@/types';
import type { ReviewModerateInput, ReviewQueryInput } from '@/validators/review.validators';
import type { Prisma } from '@prisma/client';

const log = createLogger('service:review');

/** Admin review moderation. Never permanently deletes a review — "hide"
 * soft-deletes (`deletedAt`), so moderation history and the underlying
 * review data are always recoverable/auditable. */
export class ReviewService {
  private readonly repository = new ReviewRepository();

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  async listReviews(user: AuthenticatedUser, query: ReviewQueryInput) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.ReviewWhereInput = { deletedAt: null };
    if (query.published !== undefined) {
      where.published = query.published;
    }
    if (query.productId) {
      where.productId = query.productId;
    }
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { body: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const result = await this.repository.listReviews(page, pageSize, where);
    return {
      items: result.items,
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async getReview(user: AuthenticatedUser, id: string) {
    this.assertAdmin(user);
    const review = await this.repository.getReviewById(id);
    if (!review || review.deletedAt) {
      throw new NotFoundError('Review');
    }
    return review;
  }

  async moderateReview(user: AuthenticatedUser, id: string, input: ReviewModerateInput) {
    this.assertAdmin(user);
    const existing = await this.repository.getReviewById(id);
    if (!existing || existing.deletedAt) {
      throw new NotFoundError('Review');
    }

    const data: Prisma.ReviewUpdateInput = {};
    if (input.action === 'approve') {
      data.published = true;
    } else if (input.action === 'reject') {
      data.published = false;
    } else {
      data.deletedAt = new Date();
    }

    if (input.adminReply !== undefined) {
      data.adminReply = input.adminReply;
    }

    const updated = await this.repository.updateReview(id, data);

    log.info({ reviewId: id, action: input.action, actorId: user.id }, 'Admin moderated review');

    return updated;
  }
}
