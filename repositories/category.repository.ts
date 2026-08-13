import { prisma } from '@/lib/db/prisma';
import { BaseRepository } from '@/repositories/base.repository';
import type { Prisma } from '@prisma/client';

type CategoryRecord = Prisma.CategoryGetPayload<{}>;

export class CategoryRepository extends BaseRepository<
  CategoryRecord,
  Prisma.CategoryWhereUniqueInput,
  Prisma.CategoryWhereInput,
  Prisma.CategoryCreateInput,
  Prisma.CategoryUpdateInput
> {
  constructor() {
    super(prisma.category, 'Category');
  }
}
