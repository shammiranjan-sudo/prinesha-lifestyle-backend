import { ProductStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { buildPaginationMeta } from "@/lib/http/api-response";
import { NotFoundError } from "@/lib/errors";
import { ProductCatalogRepository } from "@/repositories/product-catalog.repository";
import type {
  ProductCatalogDetailQueryInput,
  ProductCatalogListQueryInput,
  ProductCatalogRelatedQueryInput,
} from "@/validators/product-catalog.validators";

type ProductRecord = Awaited<ReturnType<ProductCatalogRepository["findProductBySlug"]>> extends infer T
  ? NonNullable<T>
  : never;

type ProductVariantRecord = ProductRecord["variants"][number];
type ProductImageRecord = ProductRecord["images"][number];
type BrandRecord = ProductRecord["brand"];
type CategoryRecord = ProductRecord["categories"][number]["category"];

type AvailabilityFilter = ProductCatalogListQueryInput["availability"];

function isUuid(value: string) {
  return /^[0-9a-fA-F-]{36}$/.test(value);
}

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function buildSeo(record: {
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalUrl: string | null;
  ogImage: string | null;
}) {
  return {
    metaTitle: record.metaTitle,
    metaDescription: record.metaDescription,
    canonicalUrl: record.canonicalUrl,
    ogImage: record.ogImage,
  };
}

function shapeImage(image: ProductImageRecord) {
  return {
    id: image.id,
    url: image.url,
    altText: image.altText,
    isPrimary: image.isPrimary,
    displayOrder: image.displayOrder,
    variantId: image.productVariantId,
  };
}

function shapeBrand(brand: BrandRecord) {
  return {
    id: brand.id,
    name: brand.name,
    slug: brand.slug,
    description: brand.description,
    seo: buildSeo(brand),
  };
}

function shapeCategory(category: CategoryRecord) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    seo: buildSeo(category),
  };
}

function isVariantAvailable(variant: ProductVariantRecord) {
  return variant.inventory?.quantity == null || variant.inventory.quantity > 0;
}

function isProductAvailable(product: ProductRecord) {
  if (product.variants.length === 0) {
    return true;
  }

  return product.variants.some(isVariantAvailable);
}

function selectPrimaryImage(product: ProductRecord, selectedVariantId?: string | null) {
  const variantImages = selectedVariantId
    ? product.images.filter((image) => image.productVariantId === selectedVariantId)
    : [];

  return variantImages[0] ?? product.images[0] ?? null;
}

function shapeVariant(variant: ProductVariantRecord) {
  const primaryImage = variant.images[0] ?? null;

  return {
    id: variant.id,
    name: variant.name,
    price: normalizeDecimal(variant.price),
    weight: variant.weight,
    isAvailable: isVariantAvailable(variant),
    primaryImage: primaryImage ? shapeImage(primaryImage) : null,
    images: variant.images.map(shapeImage),
  };
}

function pickSelectedVariant(product: ProductRecord, requestedVariantId?: string) {
  if (requestedVariantId) {
    const explicitMatch = product.variants.find((variant) => variant.id === requestedVariantId);
    if (explicitMatch) {
      return explicitMatch;
    }
  }

  return product.variants.find(isVariantAvailable) ?? product.variants[0] ?? null;
}

function shapeProduct(product: ProductRecord, requestedVariantId?: string) {
  const selectedVariant = pickSelectedVariant(product, requestedVariantId);
  const primaryImage = selectPrimaryImage(product, selectedVariant?.id ?? null);

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    defaultPrice: normalizeDecimal(product.defaultPrice),
    brand: shapeBrand(product.brand),
    categories: product.categories.map((item) => shapeCategory(item.category)),
    images: product.images.map(shapeImage),
    primaryImage: primaryImage ? shapeImage(primaryImage) : null,
    variants: product.variants.map(shapeVariant),
    selectedVariant: selectedVariant ? shapeVariant(selectedVariant) : null,
    isAvailable: isProductAvailable(product),
    seo: buildSeo(product),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

function buildAvailabilityWhere(availability?: AvailabilityFilter): Prisma.ProductWhereInput | undefined {
  if (!availability) {
    return undefined;
  }

  const availableVariantsWhere: Prisma.ProductVariantWhereInput = {
    OR: [{ inventory: null }, { inventory: { quantity: { gt: 0 } } }],
  };

  if (availability === "in_stock") {
    return {
      OR: [{ variants: { none: {} } }, { variants: { some: availableVariantsWhere } }],
    };
  }

  return {
    AND: [{ variants: { some: {} } }, { NOT: { variants: { some: availableVariantsWhere } } }],
  };
}

function buildIdentifierFilters(values?: string[]) {
  if (!values?.length) {
    return undefined;
  }

  const ids = values.filter(isUuid);
  const slugs = values.filter((value) => !ids.includes(value));

  return { ids, slugs };
}

function buildOrderBy(
  sortBy: ProductCatalogListQueryInput["sortBy"],
  sortDirection: ProductCatalogListQueryInput["sortDirection"],
) {
  return [{ [sortBy ?? "updatedAt"]: sortDirection }, { createdAt: "desc" as const }];
}

function buildBrandWhere(filters: { ids: string[]; slugs: string[] }): Prisma.BrandWhereInput | undefined {
  const conditions: Prisma.BrandWhereInput[] = [];

  if (filters.ids.length > 0) {
    conditions.push({ id: { in: filters.ids } });
  }

  if (filters.slugs.length > 0) {
    conditions.push({ slug: { in: filters.slugs } });
  }

  if (conditions.length === 0) {
    return undefined;
  }

  return { OR: conditions };
}

function buildCategoryWhere(filters: { ids: string[]; slugs: string[] }): Prisma.CategoryWhereInput | undefined {
  const conditions: Prisma.CategoryWhereInput[] = [];

  if (filters.ids.length > 0) {
    conditions.push({ id: { in: filters.ids } });
  }

  if (filters.slugs.length > 0) {
    conditions.push({ slug: { in: filters.slugs } });
  }

  if (conditions.length === 0) {
    return undefined;
  }

  return { OR: conditions };
}

export class ProductCatalogService {
  private readonly repository = new ProductCatalogRepository();

  private buildListWhere(query: ProductCatalogListQueryInput): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      status: ProductStatus.ACTIVE,
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { slug: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
        { brand: { name: { contains: query.search, mode: "insensitive" } } },
      ];
    }

    const brandFilters = buildIdentifierFilters(query.brand);
    if (brandFilters) {
      const brandWhere = buildBrandWhere(brandFilters);
      if (brandWhere) {
        where.brand = brandWhere;
      }
    }

    const categoryFilters = buildIdentifierFilters(query.category);
    if (categoryFilters) {
      const categoryWhere = buildCategoryWhere(categoryFilters);
      if (!categoryWhere) {
        return where;
      }

      where.categories = {
        some: {
          category: categoryWhere,
        },
      };
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.defaultPrice = {
        ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
        ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
      };
    }

    const availabilityWhere = buildAvailabilityWhere(query.availability);
    if (availabilityWhere) {
      const currentAnd = where.AND
        ? Array.isArray(where.AND)
          ? where.AND
          : [where.AND]
        : [];

      where.AND = [...currentAnd, availabilityWhere];
    }

    return where;
  }

  async listProducts(query: ProductCatalogListQueryInput) {
    const where = this.buildListWhere(query);
    const { items, total } = await this.repository.findProducts({
      where,
      orderBy: buildOrderBy(query.sortBy, query.sortDirection),
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      items: items.map((product) => shapeProduct(product)),
      meta: buildPaginationMeta({
        page: query.page,
        pageSize: query.pageSize,
        total,
      }),
    };
  }

  async getProductDetails(slug: string, query: ProductCatalogDetailQueryInput) {
    const product = await this.repository.findProductBySlug(slug);
    if (!product) {
      throw new NotFoundError("Product");
    }

    return shapeProduct(product, query.variantId);
  }

  async listFeaturedProducts(query: ProductCatalogListQueryInput) {
    return {
      items: [],
      meta: buildPaginationMeta({
        page: query.page,
        pageSize: query.pageSize,
        total: 0,
      }),
    };
  }

  async listNewArrivals(query: ProductCatalogListQueryInput) {
    const where = this.buildListWhere(query);
    const { items, total } = await this.repository.findProducts({
      where,
      orderBy: [{ createdAt: "desc" }, { updatedAt: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      items: items.map((product) => shapeProduct(product)),
      meta: buildPaginationMeta({
        page: query.page,
        pageSize: query.pageSize,
        total,
      }),
    };
  }

  async listRelatedProducts(slug: string, query: ProductCatalogRelatedQueryInput) {
    const productIdentity = await this.repository.findProductIdentityBySlug(slug);
    if (!productIdentity) {
      throw new NotFoundError("Product");
    }

    const availabilityWhere = buildAvailabilityWhere(query.availability);
    const start = (query.page - 1) * query.pageSize;
    const categoryTotal = await this.repository.countRelatedCategoryProducts({
      productId: productIdentity.id,
      categoryIds: productIdentity.categoryIds,
      availabilityWhere,
    });

    const brandTotal = await this.repository.countRelatedBrandProducts({
      productId: productIdentity.id,
      brandId: productIdentity.brandId,
      categoryIds: productIdentity.categoryIds,
      availabilityWhere,
    });

    const categoryItems = await this.repository.findRelatedCategoryProducts({
      productId: productIdentity.id,
      categoryIds: productIdentity.categoryIds,
      availabilityWhere,
      skip: Math.min(start, categoryTotal),
      take: query.pageSize,
    });

    const remaining = query.pageSize - categoryItems.length;
    const brandSkip = start > categoryTotal ? start - categoryTotal : 0;
    const brandItems =
      remaining > 0
        ? await this.repository.findRelatedBrandProducts({
            productId: productIdentity.id,
            brandId: productIdentity.brandId,
            categoryIds: productIdentity.categoryIds,
            availabilityWhere,
            skip: brandSkip,
            take: remaining,
          })
        : [];

    const pageItems = [...categoryItems, ...brandItems].map((product) => shapeProduct(product));

    return {
      items: pageItems,
      meta: buildPaginationMeta({
        page: query.page,
        pageSize: query.pageSize,
        total: categoryTotal + brandTotal,
      }),
    };
  }

  async listBrands() {
    const brands = await this.repository.findBrands();

    return brands.map(({ brand, productCount }) => ({
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      description: brand.description,
      productCount,
      seo: buildSeo(brand),
    }));
  }

  async listCategories() {
    const categories = await this.repository.findCategories();

    return categories.map(({ category, productCount }) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      productCount,
      seo: buildSeo(category),
    }));
  }
}
