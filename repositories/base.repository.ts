import { NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type {
  FindManyOptions,
  PaginatedResult,
  PrismaDelegate,
} from "@/repositories/types";

/**
 * Generic repository base class implementing the Repository pattern.
 *
 * Every concrete repository (e.g. `UserRepository`, `ProductRepository` —
 * added alongside their respective business modules, NOT here) extends
 * this class and supplies:
 *   - the Prisma delegate to operate on (`prisma.user`, `prisma.product`, …)
 *   - a human-readable entity name, used for `NotFoundError` messages
 *
 * This keeps CRUD plumbing (and its error handling) written exactly once,
 * satisfying the "no duplicated logic" / SOLID (single-responsibility,
 * open-closed) requirements: subclasses only add domain-specific queries,
 * never re-implement `findById`, `create`, etc.
 *
 * Example (illustrative only — not part of this foundation task):
 *
 *   class UserRepository extends BaseRepository<
 *     User, Prisma.UserWhereUniqueInput, Prisma.UserWhereInput,
 *     Prisma.UserCreateInput, Prisma.UserUpdateInput
 *   > {
 *     constructor() { super(prisma.user, "User"); }
 *   }
 */
export abstract class BaseRepository<
  TModel,
  TWhereUnique,
  TWhere,
  TCreateInput,
  TUpdateInput,
> {
  protected readonly log: ReturnType<typeof createLogger>;

  constructor(
    protected readonly delegate: PrismaDelegate<
      TModel,
      TWhereUnique,
      TWhere,
      TCreateInput,
      TUpdateInput
    >,
    protected readonly entityName: string,
  ) {
    // Assigned in the constructor body (not as a field initializer) because
    // field initializers run before parameter properties are assigned —
    // `this.entityName` would otherwise be read before it's set.
    this.log = createLogger(`repository:${entityName}`);
  }

  async findById(where: TWhereUnique): Promise<TModel | null> {
    return this.delegate.findUnique({ where });
  }

  /** Same as `findById` but throws `NotFoundError` instead of returning null. */
  async findByIdOrThrow(where: TWhereUnique): Promise<TModel> {
    const entity = await this.findById(where);
    if (!entity) {
      throw new NotFoundError(this.entityName);
    }
    return entity;
  }

  async findFirst(where?: TWhere): Promise<TModel | null> {
    return this.delegate.findFirst({ where });
  }

  async findMany(options: FindManyOptions<TWhere> = {}): Promise<TModel[]> {
    return this.delegate.findMany(options);
  }

  async count(where?: TWhere): Promise<number> {
    return this.delegate.count({ where });
  }

  /** Offset-based pagination helper shared by every list endpoint. */
  async paginate(
    options: FindManyOptions<TWhere> & { page: number; pageSize: number },
  ): Promise<PaginatedResult<TModel>> {
    const { page, pageSize, ...rest } = options;
    const skip = Math.max(0, (page - 1) * pageSize);

    const [items, total] = await Promise.all([
      this.delegate.findMany({ ...rest, skip, take: pageSize }),
      this.delegate.count({ where: rest.where }),
    ]);

    return { items, total };
  }

  async create(data: TCreateInput): Promise<TModel> {
    this.log.debug("create");
    return this.delegate.create({ data });
  }

  async update(where: TWhereUnique, data: TUpdateInput): Promise<TModel> {
    this.log.debug("update");
    return this.delegate.update({ where, data });
  }

  async delete(where: TWhereUnique): Promise<TModel> {
    this.log.debug("delete");
    return this.delegate.delete({ where });
  }
}
