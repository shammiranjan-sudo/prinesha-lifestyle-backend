import { ROLES } from '@/constants';
import { ConflictError, ForbiddenError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { BaseService } from '@/services/base.service';
import { DiscountRepository } from '@/repositories/discount.repository';
import type { AuthenticatedUser } from '@/types';
import type {
  DiscountCreateInput,
  DiscountQueryInput,
  DiscountUpdateInput,
} from '@/validators/discount.validators';
import { Prisma } from '@prisma/client';

const log = createLogger('service:discount');

type DiscountRecord = Prisma.DiscountGetPayload<{}>;

/**
 * Admin coupon/discount CRUD over the existing `Discount` model. Checkout
 * itself already re-validates `active`/`startsAt`/`endsAt` independently
 * (`CartPricingService`, `OrderService.validateCoupon`) whenever a coupon is
 * applied or an order is placed — this service is not the only gate against
 * an invalid discount reaching checkout, it's the admin authoring surface,
 * and input here is validated the same way (`validators/discount.validators.ts`).
 */
export class DiscountService extends BaseService<
  DiscountRecord,
  Prisma.DiscountWhereUniqueInput,
  Prisma.DiscountWhereInput,
  Prisma.DiscountCreateInput,
  Prisma.DiscountUpdateInput,
  DiscountRepository
> {
  constructor() {
    super(new DiscountRepository(), 'Discount');
  }

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  async createDiscount(user: AuthenticatedUser, input: DiscountCreateInput) {
    this.assertAdmin(user);

    try {
      const created = await this.repository.create({
        code: input.code,
        type: input.type,
        amount: input.amount,
        percentage: input.percentage ?? null,
        active: input.active ?? true,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      });
      log.info({ discountId: created.id, code: created.code }, 'Discount created');
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A discount with this code already exists');
      }
      throw error;
    }
  }

  async updateDiscount(
    user: AuthenticatedUser,
    where: Prisma.DiscountWhereUniqueInput,
    input: DiscountUpdateInput
  ) {
    this.assertAdmin(user);

    try {
      const updated = await this.repository.update(where, input);
      log.info({ discountId: where.id }, 'Discount updated');
      return updated;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A discount with this code already exists');
      }
      throw error;
    }
  }

  async deactivateDiscount(user: AuthenticatedUser, where: Prisma.DiscountWhereUniqueInput) {
    this.assertAdmin(user);
    const updated = await this.repository.update(where, { active: false });
    log.info({ discountId: where.id }, 'Discount deactivated');
    return updated;
  }

  async activateDiscount(user: AuthenticatedUser, where: Prisma.DiscountWhereUniqueInput) {
    this.assertAdmin(user);
    const updated = await this.repository.update(where, { active: true });
    log.info({ discountId: where.id }, 'Discount activated');
    return updated;
  }

  async getDiscount(where: Prisma.DiscountWhereUniqueInput) {
    return this.repository.findByIdOrThrow(where);
  }

  async listDiscounts(query: DiscountQueryInput) {
    const where: Prisma.DiscountWhereInput = { deletedAt: null };
    if (query.active !== undefined) {
      where.active = query.active;
    }
    if (query.search) {
      where.code = { contains: query.search, mode: 'insensitive' };
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const items = await this.repository.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    const total = await this.repository.count(where);

    return { items, total, page, pageSize };
  }
}
