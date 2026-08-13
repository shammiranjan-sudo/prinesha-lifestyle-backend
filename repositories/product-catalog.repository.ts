import { ProductStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { createLogger } from "@/lib/logger";

const log = createLogger("repository:product-catalog");

const publicBrandArgs = {
  select: {
    id: true,
    name: true,
    slug: true,
    description: true,
    metaTitle: true,
    metaDescription: true,
    canonicalUrl: true,
    ogImage: true,
  },
} satisfies Prisma.BrandDefaultArgs;

const publicCategoryArgs = {
  select: {
    id: true,
    name: true,
    slug: true,
    description: true,
    metaTitle: true,
    metaDescription: true,
    canonicalUrl: true,
    ogImage: true,
  },
} satisfies Prisma.CategoryDefaultArgs;

const publicProductImageSelect = {
  id: true,
  url: true,
  altText: true,
  isPrimary: true,
  displayOrder: true,
  productVariantId: true,
} satisfies Prisma.ProductImageSelect;

const publicProductArgs = {
  include: {
    brand: publicBrandArgs,
    categories: {
      select: {
        category: publicCategoryArgs,
      },
      orderBy: {
        category: {
          name: "asc",
        },
      },
    },
    images: {
      where: { deletedAt: null },
      orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
      select: publicProductImageSelect,
    },
    variants: {
      orderBy: [{ createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        price: true,
        weight: true,
        inventory: {
          select: {
            quantity: true,
          },
        },
        images: {
          where: { deletedAt: null },
          orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
          select: publicProductImageSelect,
        },
      },
    },
  },
} satisfies Prisma.ProductDefaultArgs;

type PublicProductRecord = Prisma.ProductGetPayload<typeof publicProductArgs>;
type PublicBrandRecord = Prisma.BrandGetPayload<typeof publicBrandArgs>;
type PublicCategoryRecord = Prisma.CategoryGetPayload<typeof publicCategoryArgs>;

const activeProductWhere: Prisma.ProductWhereInput = {
  deletedAt: null,
  status: ProductStatus.ACTIVE,
};

export class ProductCatalogRepository {
  private buildRelatedCategoryWhere(params: {
    productId: string;
    categoryIds: string[];
    availabilityWhere?: Prisma.ProductWhereInput;
  }): Prisma.ProductWhereInput {
    return {
      ...activeProductWhere,
      id: { not: params.productId },
      ...(params.availabilityWhere ?? {}),
      categories: {
        some: {
          categoryId: { in: params.categoryIds },
        },
      },
    };
  }

  private buildRelatedBrandWhere(params: {
    productId: string;
    brandId: string;
    categoryIds: string[];
    availabilityWhere?: Prisma.ProductWhereInput;
  }): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {
      ...activeProductWhere,
      id: { not: params.productId },
      brandId: params.brandId,
      ...(params.availabilityWhere ?? {}),
    };

    if (params.categoryIds.length > 0) {
      where.NOT = {
        categories: {
          some: {
            categoryId: { in: params.categoryIds },
          },
        },
      };
    }

    return where;
  }

  async findProducts(params: {
    where: Prisma.ProductWhereInput;
    orderBy: Prisma.ProductOrderByWithRelationInput | Prisma.ProductOrderByWithRelationInput[];
    skip: number;
    take: number;
  }) {
    log.debug({ where: params.where, orderBy: params.orderBy }, "findProducts");

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where: params.where,
        orderBy: params.orderBy,
        skip: params.skip,
        take: params.take,
        ...publicProductArgs,
      }),
      prisma.product.count({ where: params.where }),
    ]);

    return { items, total };
  }

  async findProductBySlug(slug: string): Promise<PublicProductRecord | null> {
    log.debug({ slug }, "findProductBySlug");
    return prisma.product.findFirst({
      where: {
        ...activeProductWhere,
        slug,
      },
      ...publicProductArgs,
    });
  }

  async findProductIdentityBySlug(slug: string): Promise<{
    id: string;
    brandId: string;
    categoryIds: string[];
  } | null> {
    return prisma.product.findFirst({
      where: {
        ...activeProductWhere,
        slug,
      },
      select: {
        id: true,
        brandId: true,
        categories: {
          select: {
            categoryId: true,
          },
        },
      },
    }).then((product) => {
      if (!product) {
        return null;
      }

      return {
        id: product.id,
        brandId: product.brandId,
        categoryIds: product.categories.map((category) => category.categoryId),
      };
    });
  }

  async countRelatedCategoryProducts(params: {
    productId: string;
    categoryIds: string[];
    availabilityWhere?: Prisma.ProductWhereInput;
  }) {
    if (params.categoryIds.length === 0) {
      return 0;
    }

    return prisma.product.count({
      where: this.buildRelatedCategoryWhere(params),
    });
  }

  async findRelatedCategoryProducts(params: {
    productId: string;
    categoryIds: string[];
    availabilityWhere?: Prisma.ProductWhereInput;
    skip: number;
    take: number;
  }) {
    if (params.categoryIds.length === 0 || params.take <= 0) {
      return [] as PublicProductRecord[];
    }

    return prisma.product.findMany({
      where: this.buildRelatedCategoryWhere(params),
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip: params.skip,
      take: params.take,
      ...publicProductArgs,
    });
  }

  async countRelatedBrandProducts(params: {
    productId: string;
    brandId: string;
    categoryIds: string[];
    availabilityWhere?: Prisma.ProductWhereInput;
  }) {
    return prisma.product.count({
      where: this.buildRelatedBrandWhere(params),
    });
  }

  async findRelatedBrandProducts(params: {
    productId: string;
    brandId: string;
    categoryIds: string[];
    availabilityWhere?: Prisma.ProductWhereInput;
    skip: number;
    take: number;
  }) {
    if (params.take <= 0) {
      return [] as PublicProductRecord[];
    }

    return prisma.product.findMany({
      where: this.buildRelatedBrandWhere(params),
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip: params.skip,
      take: params.take,
      ...publicProductArgs,
    });
  }

  async findBrands(): Promise<Array<{ brand: PublicBrandRecord; productCount: number }>> {
    const grouped = await prisma.product.groupBy({
      by: ["brandId"],
      where: activeProductWhere,
      _count: {
        _all: true,
      },
    });

    if (grouped.length === 0) {
      return [];
    }

    const countByBrandId = new Map(grouped.map((item) => [item.brandId, item._count._all]));

    const brands = await prisma.brand.findMany({
      where: {
        deletedAt: null,
        id: { in: grouped.map((item) => item.brandId) },
      },
      orderBy: { name: "asc" },
      ...publicBrandArgs,
    });

    return brands.map((brand) => ({
      brand,
      productCount: countByBrandId.get(brand.id) ?? 0,
    }));
  }

  async findCategories(): Promise<Array<{ category: PublicCategoryRecord; productCount: number }>> {
    const grouped = await prisma.productCategory.groupBy({
      by: ["categoryId"],
      where: {
        product: activeProductWhere,
      },
      _count: {
        _all: true,
      },
    });

    if (grouped.length === 0) {
      return [];
    }

    const countByCategoryId = new Map(grouped.map((item) => [item.categoryId, item._count._all]));

    const categories = await prisma.category.findMany({
      where: {
        deletedAt: null,
        id: { in: grouped.map((item) => item.categoryId) },
      },
      orderBy: { name: "asc" },
      ...publicCategoryArgs,
    });

    return categories.map((category) => ({
      category,
      productCount: countByCategoryId.get(category.id) ?? 0,
    }));
  }
}
