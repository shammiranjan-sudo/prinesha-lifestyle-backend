import { createLogger } from "@/lib/logger";
import type { BaseRepository } from "@/repositories/base.repository";
import type { FindManyOptions, PaginatedResult } from "@/repositories/types";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/http/api-response";

/**
 * Generic service base class implementing the Service layer of the
 * repository/service/controller (route handler) split:
 *
 *   route handler -> service (orchestration, authorization, business rules)
 *   -> repository (persistence only)
 *
 * `BaseService` wraps a `BaseRepository` and adds template-method hooks
 * (`beforeCreate`, `afterCreate`, `beforeUpdate`, `afterUpdate`,
 * `beforeDelete`) that concrete services override to add cross-cutting
 * behavior (audit logging, cache invalidation, domain events) without
 * duplicating CRUD orchestration in every service.
 *
 * No business/domain services are implemented here — this is the
 * reusable base that `UserService`, `ProductService`, etc. will extend.
 */
export abstract class BaseService<
  TModel,
  TWhereUnique,
  TWhere,
  TCreateInput,
  TUpdateInput,
  TRepository extends BaseRepository<TModel, TWhereUnique, TWhere, TCreateInput, TUpdateInput> = BaseRepository<
    TModel,
    TWhereUnique,
    TWhere,
    TCreateInput,
    TUpdateInput
  >,
> {
  protected readonly log: ReturnType<typeof createLogger>;

  constructor(
    protected readonly repository: TRepository,
    protected readonly entityName: string,
  ) {
    // Assigned in the constructor body — see BaseRepository for why this
    // can't be a field initializer.
    this.log = createLogger(`service:${entityName}`);
  }

  async getById(where: TWhereUnique): Promise<TModel> {
    return this.repository.findByIdOrThrow(where);
  }

  async list(
    options: FindManyOptions<TWhere> & { page?: number; pageSize?: number },
  ): Promise<{ items: TModel[]; meta: PaginationMeta }> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 20;

    const result: PaginatedResult<TModel> = await this.repository.paginate({
      ...options,
      page,
      pageSize,
    });

    return {
      items: result.items,
      meta: buildPaginationMeta({ page, pageSize, total: result.total }),
    };
  }

  async create(data: TCreateInput): Promise<TModel> {
    await this.beforeCreate(data);
    const entity = await this.repository.create(data);
    await this.afterCreate(entity);
    return entity;
  }

  async update(where: TWhereUnique, data: TUpdateInput): Promise<TModel> {
    await this.beforeUpdate(where, data);
    const entity = await this.repository.update(where, data);
    await this.afterUpdate(entity);
    return entity;
  }

  async delete(where: TWhereUnique): Promise<TModel> {
    await this.beforeDelete(where);
    return this.repository.delete(where);
  }

  // ---- Template-method hooks — override in subclasses, no-op by default ----
  protected async beforeCreate(_data: TCreateInput): Promise<void> {}
  protected async afterCreate(_entity: TModel): Promise<void> {}
  protected async beforeUpdate(
    _where: TWhereUnique,
    _data: TUpdateInput,
  ): Promise<void> {}
  protected async afterUpdate(_entity: TModel): Promise<void> {}
  protected async beforeDelete(_where: TWhereUnique): Promise<void> {}
}
