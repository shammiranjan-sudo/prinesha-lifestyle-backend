import { ConflictError, NotFoundError } from "@/lib/errors";
import { buildPaginationMeta } from "@/lib/http/api-response";
import { WishlistRepository } from "@/repositories/wishlist.repository";
import type { AuthenticatedUser } from "@/types";
import type { WishlistAddInput, WishlistListQueryInput } from "@/validators/wishlist.validators";
import type { Prisma } from "@prisma/client";

type WishlistItemRecord = Awaited<ReturnType<WishlistRepository["findWishlistItems"]>>["items"][number];

type ProductBrand = NonNullable<WishlistItemRecord["product"]["brand"]>;
type ProductCategory = NonNullable<WishlistItemRecord["product"]["categories"][number]["category"]>;
type ProductImage = WishlistItemRecord["product"]["images"][number];
type ProductVariant = NonNullable<WishlistItemRecord["product"]["variants"][number]>;
type ProductSummary = WishlistItemRecord["product"];

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function selectPrimaryImage(images: ProductImage[]) {
  return images[0] ?? null;
}

function shapeBrand(brand: ProductBrand) {
  return {
    id: brand.id,
    name: brand.name,
    slug: brand.slug,
    description: brand.description,
    seo: {
      metaTitle: brand.metaTitle,
      metaDescription: brand.metaDescription,
      canonicalUrl: brand.canonicalUrl,
      ogImage: brand.ogImage,
    },
  };
}

function shapeCategory(category: ProductCategory) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    seo: {
      metaTitle: category.metaTitle,
      metaDescription: category.metaDescription,
      canonicalUrl: category.canonicalUrl,
      ogImage: category.ogImage,
    },
  };
}

function shapeImage(image: ProductImage) {
  return {
    id: image.id,
    url: image.url,
    altText: image.altText,
    isPrimary: image.isPrimary,
    displayOrder: image.displayOrder,
    variantId: image.productVariantId,
  };
}

function shapeVariant(variant: ProductVariant) {
  const primaryImage = selectPrimaryImage(variant.images);

  return {
    id: variant.id,
    name: variant.name,
    price: normalizeDecimal(variant.price),
    isAvailable: (variant.inventory?.quantity ?? 0) > 0,
    primaryImage: primaryImage ? shapeImage(primaryImage) : null,
  };
}

function shapeProduct(product: ProductSummary) {
  const primaryImage = selectPrimaryImage(product.images);
  const selectedVariant = product.variants[0] ?? null;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    primaryImage: primaryImage ? shapeImage(primaryImage) : null,
    selectedVariant: selectedVariant ? shapeVariant(selectedVariant) : null,
    currentPrice: selectedVariant ? normalizeDecimal(selectedVariant.price) : null,
    availability: selectedVariant ? ((selectedVariant.inventory?.quantity ?? 0) > 0 ? "in_stock" : "out_of_stock") : "in_stock",
    brand: shapeBrand(product.brand),
    categories: product.categories.map((item) => shapeCategory(item.category)),
  };
}

export class WishlistService {
  private readonly repository = new WishlistRepository();

  async listWishlist(user: AuthenticatedUser, query: WishlistListQueryInput) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const wishlist = await this.repository.ensureWishlist(customer.id);
    const { items, total } = await this.repository.findWishlistItems(wishlist.customerId, {
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      items: items.map((item) => ({
        id: item.id,
        product: shapeProduct(item.product),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      meta: buildPaginationMeta({
        page: query.page,
        pageSize: query.pageSize,
        total,
      }),
    };
  }

  async addProduct(user: AuthenticatedUser, data: WishlistAddInput) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const wishlist = await this.repository.ensureWishlist(customer.id);
    const product = await this.repository.findActiveProductById(data.productId);

    if (!product) {
      throw new NotFoundError("Product");
    }

    const existing = await this.repository.findExistingProductItem(wishlist.id, data.productId);
    if (existing) {
      throw new ConflictError("Product is already in the wishlist");
    }

    const selectedVariant = product.variants[0] ?? null;
    if (!selectedVariant) {
      throw new NotFoundError("Product variant");
    }

    const created = await this.repository.createWishlistItem(wishlist.id, product.id);

    return {
      id: created.id,
      product: shapeProduct(product),
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  async removeProduct(user: AuthenticatedUser, productId: string) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const wishlist = await this.repository.ensureWishlist(customer.id);
    const removedCount = await this.repository.removeProductFromWishlist(wishlist.id, productId);

    if (removedCount === 0) {
      throw new NotFoundError("Wishlist item");
    }

    return { deleted: true };
  }
}
