/**
 * Minimal structural contract a Prisma model delegate must satisfy to be
 * usable by `BaseRepository`.
 *
 * Deliberately NOT imported from `@prisma/client`'s generated model
 * delegates — the real schema (~40 models) is owned elsewhere and locked
 * for this task. By depending only on this structural shape, the
 * repository layer compiles and is fully testable today, and will work
 * unmodified against `prisma.user`, `prisma.product`, `prisma.order`, etc.
 * the moment the real schema lands, as long as each delegate exposes the
 * standard Prisma CRUD methods (which every model delegate does).
 */
export interface PrismaDelegate<
  TModel,
  TWhereUnique,
  TWhere,
  TCreateInput,
  TUpdateInput,
> {
  findUnique(args: { where: TWhereUnique }): Promise<TModel | null>;
  findFirst(args?: { where?: TWhere }): Promise<TModel | null>;
  findMany(args?: {
    where?: TWhere;
    skip?: number;
    take?: number;
    orderBy?: unknown;
  }): Promise<TModel[]>;
  count(args?: { where?: TWhere }): Promise<number>;
  create(args: { data: TCreateInput }): Promise<TModel>;
  update(args: { where: TWhereUnique; data: TUpdateInput }): Promise<TModel>;
  delete(args: { where: TWhereUnique }): Promise<TModel>;
}

export interface FindManyOptions<TWhere, TOrderBy = unknown> {
  where?: TWhere;
  skip?: number;
  take?: number;
  orderBy?: TOrderBy;
}

export interface PaginatedResult<TModel> {
  items: TModel[];
  total: number;
}
