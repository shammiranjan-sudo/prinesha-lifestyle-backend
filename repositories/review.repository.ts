import { prisma } from '@/lib/db/prisma';
import type { Prisma } from '@prisma/client';

export class ReviewRepository {
  async listReviews(page: number, pageSize: number, where: Prisma.ReviewWhereInput = {}) {
    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      prisma.review.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          product: { select: { id: true, name: true, slug: true } },
          customer: { select: { id: true, email: true, fullName: true } },
        },
      }),
      prisma.review.count({ where }),
    ]);

    return { items, total };
  }

  async getReviewById(id: string) {
    return prisma.review.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, slug: true } },
        customer: { select: { id: true, email: true, fullName: true } },
      },
    });
  }

  async updateReview(id: string, data: Prisma.ReviewUpdateInput) {
    return prisma.review.update({ where: { id }, data });
  }
}
