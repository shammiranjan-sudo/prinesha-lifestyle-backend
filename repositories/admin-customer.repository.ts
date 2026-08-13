import { prisma } from '@/lib/db/prisma';
import type { Prisma } from '@prisma/client';

/**
 * Explicit `select` (never `include`) everywhere in this file — deliberately
 * so that adding a sensitive column to `User` later (or forgetting this
 * exists) can't silently start leaking it through the admin customer API.
 * `passwordHash`, `refreshTokens`/`loginSessions` (hashes only anyway, but
 * still), and anything payment-related are never selected here.
 */
const customerSummarySelect = {
  id: true,
  email: true,
  fullName: true,
  firstName: true,
  lastName: true,
  phone: true,
  gender: true,
  dateOfBirth: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      role: true,
      isActive: true,
      emailVerified: true,
      createdAt: true,
    },
  },
} satisfies Prisma.CustomerSelect;

export class AdminCustomerRepository {
  async listCustomers(page: number, pageSize: number, where: Prisma.CustomerWhereInput = {}) {
    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: pageSize,
        select: customerSummarySelect,
      }),
      prisma.customer.count({ where }),
    ]);

    return { items, total };
  }

  async getCustomerById(id: string) {
    return prisma.customer.findUnique({
      where: { id },
      select: customerSummarySelect,
    });
  }

  /** Toggles the account's ability to authenticate — `verifyCredentials`
   * already rejects login for `isActive: false` users, so this has a real
   * functional effect, not just a display flag. */
  async setUserActiveStatus(userId: string, isActive: boolean) {
    return prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, isActive: true },
    });
  }
}
