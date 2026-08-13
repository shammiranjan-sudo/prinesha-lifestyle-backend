import { ROLES } from "@/constants";
import { ForbiddenError } from "@/lib/errors";
import { BaseService } from "@/services/base.service";
import { ProductRepository } from "@/repositories/product.repository";
import type { AuthenticatedUser } from "@/types";
import type { ProductCreateInput, ProductQueryInput, ProductUpdateInput } from "@/validators/product.validators";
import { createLogger } from "@/lib/logger";
import type { Prisma } from "@prisma/client";

const log = createLogger("service:product");

type ProductRecord = Prisma.ProductGetPayload<{}>;

type ProductCreatePayload = Prisma.ProductCreateInput;
type ProductUpdatePayload = Prisma.ProductUpdateInput;
type ProductVariantInput = NonNullable<ProductCreateInput["variants"]>[number];
type ProductVariantPersistenceInput = {
  name: string;
  sku: string;
  price: Prisma.Decimal | number;
  weight?: number | null;
  metadata?: Prisma.InputJsonValue;
  inventory?: {
    quantity?: number | null;
    warehouse?: string | null;
  };
  images?: Array<{
    url: string;
    altText?: string | null;
    isPrimary?: boolean;
    displayOrder?: number;
  }>;
};

export class ProductService extends BaseService<
  ProductRecord,
  Prisma.ProductWhereUniqueInput,
  Prisma.ProductWhereInput,
  ProductCreatePayload,
  ProductUpdatePayload,
  ProductRepository
> {
  constructor() {
    super(new ProductRepository(), "Product");
  }

  async ensureAdmin(user: AuthenticatedUser): Promise<void> {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  private buildSlug(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  }

  private buildVariantPersistenceInput(variant: ProductVariantInput, index: number, fallbackName: string): ProductVariantPersistenceInput {
    const name = variant.name ?? fallbackName;
    const normalizedName = name.trim() || `Variant ${index + 1}`;
    const normalizedSku = variant.sku ?? `${this.buildSlug(normalizedName)}-${index + 1}`;

    return {
      name: normalizedName,
      sku: normalizedSku,
      price: variant.price ?? 0,
      weight: variant.weight ?? undefined,
      metadata: variant.metadata ?? undefined,
      inventory: variant.inventory
        ? {
            quantity: variant.inventory.quantity ?? 0,
            warehouse: variant.inventory.warehouse ?? null,
          }
        : undefined,
      images: variant.images?.length
        ? variant.images.map((image) => ({ ...image }))
        : undefined,
    };
  }

  private buildCreatePayload(input: ProductCreateInput): { productData: ProductCreatePayload; variants: ProductVariantPersistenceInput[] } {
    const { categoryIds, images, variants, ...productData } = input;
    const slug = input.slug ?? this.buildSlug(input.name);

    return {
      productData: {
        ...productData,
        brand: { connect: { id: productData.brandId } },
        slug,
        categories: categoryIds?.length
          ? {
              create: categoryIds.map((categoryId) => ({ category: { connect: { id: categoryId } } })),
            }
          : undefined,
        images: images?.length
          ? { create: images.map((image) => ({ ...image })) }
          : undefined,
      },
      variants: variants?.length
        ? variants.map((variant, index) => this.buildVariantPersistenceInput(variant, index, slug))
        : [],
    };
  }

  private buildUpdatePayload(input: ProductUpdateInput): { updateData: ProductUpdatePayload; variants?: ProductVariantPersistenceInput[] } {
    const { categoryIds, images, variants, ...productData } = input;
    const updateData: ProductUpdatePayload = {
      ...productData,
    };

    if (input.name) {
      updateData.slug = this.buildSlug(input.name);
    }

    if (categoryIds !== undefined) {
      updateData.categories = {
        deleteMany: {},
        create: categoryIds.map((categoryId) => ({ category: { connect: { id: categoryId } } })),
      };
    }

    if (images !== undefined) {
      updateData.images = {
        deleteMany: {},
        create: images.map((image) => ({ ...image })),
      };
    }

    return {
      updateData,
      variants: variants?.length
        ? variants.map((variant, index) => this.buildVariantPersistenceInput(variant, index, "variant"))
        : variants !== undefined
          ? []
          : undefined,
    };
  }

  async createProduct(user: AuthenticatedUser, input: ProductCreateInput) {
    await this.ensureAdmin(user);
    const { productData, variants } = this.buildCreatePayload(input);
    const created = await this.repository.createWithRelations(productData, variants);

    log.info({ productId: created.id }, "Product created");
    return created;
  }

  async updateProduct(user: AuthenticatedUser, where: Prisma.ProductWhereUniqueInput, input: ProductUpdateInput) {
    await this.ensureAdmin(user);
    const { updateData, variants } = this.buildUpdatePayload(input);
    const updated = await this.repository.updateWithRelations(where, updateData, variants);
    log.info({ productId: where.id }, "Product updated");
    return updated;
  }

  async deleteProduct(user: AuthenticatedUser, where: Prisma.ProductWhereUniqueInput) {
    await this.ensureAdmin(user);
    const deleted = await this.repository.update(where, { deletedAt: new Date() });
    log.info({ productId: where.id }, "Product soft deleted");
    return deleted;
  }

  async getProduct(where: Prisma.ProductWhereUniqueInput) {
    return this.repository.findByIdOrThrow(where);
  }

  async listProducts(query: ProductQueryInput) {
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { slug: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.brandId) {
      where.brandId = query.brandId;
    }

    if (query.categoryId) {
      where.categories = {
        some: { categoryId: query.categoryId },
      };
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const defaultPriceFilter: Prisma.DecimalFilter = {};
      if (query.minPrice !== undefined) {
        defaultPriceFilter.gte = query.minPrice;
      }
      if (query.maxPrice !== undefined) {
        defaultPriceFilter.lte = query.maxPrice;
      }
      where.defaultPrice = defaultPriceFilter;
    }

    const orderBy: Prisma.ProductOrderByWithRelationInput = {
      [query.sortBy ?? "createdAt"]: query.sortDirection,
    };

    const items = await this.repository.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    const total = await this.repository.count(where);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
