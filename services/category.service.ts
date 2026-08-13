import { ROLES } from '@/constants';
import { ConflictError, ForbiddenError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { BaseService } from '@/services/base.service';
import { CategoryRepository } from '@/repositories/category.repository';
import type { AuthenticatedUser } from '@/types';
import type {
  CategoryCreateInput,
  CategoryQueryInput,
  CategoryUpdateInput,
} from '@/validators/category.validators';
import { Prisma } from '@prisma/client';

const log = createLogger('service:category');

type CategoryRecord = Prisma.CategoryGetPayload<{}>;

/**
 * Admin category CRUD. The schema has no parent/child relationship on
 * `Category` and no explicit sort-order column (see `prisma/schema.prisma`)
 * — so there is no category hierarchy to guard against circular references
 * in, and no ordering field to expose. Both are "where supported by the
 * existing schema" per this phase's scope, and neither is; adding them
 * would be a schema redesign, not an admin-API addition, so this
 * deliberately implements only what the current model supports:
 * create/update/list/retrieve plus activate/deactivate via the existing
 * `deletedAt` soft-delete column (there is no separate `isActive` field).
 */
export class CategoryService extends BaseService<
  CategoryRecord,
  Prisma.CategoryWhereUniqueInput,
  Prisma.CategoryWhereInput,
  Prisma.CategoryCreateInput,
  Prisma.CategoryUpdateInput,
  CategoryRepository
> {
  constructor() {
    super(new CategoryRepository(), 'Category');
  }

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  private buildSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  async createCategory(user: AuthenticatedUser, input: CategoryCreateInput) {
    this.assertAdmin(user);
    const slug = input.slug ?? this.buildSlug(input.name);

    try {
      const created = await this.repository.create({ ...input, slug });
      log.info({ categoryId: created.id }, 'Category created');
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A category with this slug already exists');
      }
      throw error;
    }
  }

  async updateCategory(
    user: AuthenticatedUser,
    where: Prisma.CategoryWhereUniqueInput,
    input: CategoryUpdateInput
  ) {
    this.assertAdmin(user);
    const data: Prisma.CategoryUpdateInput = { ...input };
    if (input.name && !input.slug) {
      data.slug = this.buildSlug(input.name);
    }

    try {
      const updated = await this.repository.update(where, data);
      log.info({ categoryId: where.id }, 'Category updated');
      return updated;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A category with this slug already exists');
      }
      throw error;
    }
  }

  /** "Deactivate" — this schema has no separate `isActive` flag, so this
   * reuses the existing soft-delete column, consistent with how
   * `ProductService.deleteProduct` already treats `deletedAt`. */
  async deactivateCategory(user: AuthenticatedUser, where: Prisma.CategoryWhereUniqueInput) {
    this.assertAdmin(user);
    const updated = await this.repository.update(where, { deletedAt: new Date() });
    log.info({ categoryId: where.id }, 'Category deactivated');
    return updated;
  }

  async activateCategory(user: AuthenticatedUser, where: Prisma.CategoryWhereUniqueInput) {
    this.assertAdmin(user);
    const updated = await this.repository.update(where, { deletedAt: null });
    log.info({ categoryId: where.id }, 'Category activated');
    return updated;
  }

  async getCategory(where: Prisma.CategoryWhereUniqueInput) {
    return this.repository.findByIdOrThrow(where);
  }

  async listCategories(query: CategoryQueryInput) {
    const where: Prisma.CategoryWhereInput = query.includeInactive ? {} : { deletedAt: null };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { slug: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const items = await this.repository.findMany({
      where,
      orderBy: { name: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    const total = await this.repository.count(where);

    return { items, total, page, pageSize };
  }
}
