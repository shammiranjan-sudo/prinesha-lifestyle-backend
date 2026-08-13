import { prisma } from '@/lib/db/prisma';
import { BaseRepository } from '@/repositories/base.repository';
import type { Prisma } from '@prisma/client';

type DiscountRecord = Prisma.DiscountGetPayload<{}>;

export class DiscountRepository extends BaseRepository<
  DiscountRecord,
  Prisma.DiscountWhereUniqueInput,
  Prisma.DiscountWhereInput,
  Prisma.DiscountCreateInput,
  Prisma.DiscountUpdateInput
> {
  constructor() {
    super(prisma.discount, 'Discount');
  }
}
