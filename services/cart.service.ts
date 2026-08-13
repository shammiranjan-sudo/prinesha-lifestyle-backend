import { ConflictError, NotFoundError } from "@/lib/errors";
import { CartRepository } from "@/repositories/cart.repository";
import type { AuthenticatedUser } from "@/types";
import type { CartAddInput, CartUpdateInput } from "@/validators/cart.validators";
import type { Prisma } from "@prisma/client";

type CartItemRecord = Awaited<ReturnType<CartRepository["findCartItems"]>>[number];

type ProductBrand = NonNullable<CartItemRecord["variant"]["product"]["brand"]>;
type ProductCategory = NonNullable<CartItemRecord["variant"]["product"]["categories"][number]["category"]>;
type ProductImage = CartItemRecord["variant"]["images"][number];

type ProductVariantRecord = CartItemRecord["variant"];

type ProductSummary = CartItemRecord["variant"]["product"];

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

function shapeVariant(variant: ProductVariantRecord) {
  const primaryImage = selectPrimaryImage(variant.images);

  return {
    id: variant.id,
    name: variant.name,
    sku: variant.sku,
    price: normalizeDecimal(variant.price),
    primaryImage: primaryImage ? shapeImage(primaryImage) : null,
  };
}

function shapeProduct(product: ProductSummary) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    brand: shapeBrand(product.brand),
    categories: product.categories.map((item) => shapeCategory(item.category)),
  };
}

function getAvailability(variant: ProductVariantRecord) {
  const inventoryQuantity = variant.inventory?.quantity ?? 0;
  return inventoryQuantity > 0 ? "in_stock" : "out_of_stock";
}

export class CartService {
  private readonly repository = new CartRepository();

  async getCart(user: AuthenticatedUser) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const cart = await this.repository.ensureCart(customer.id);
    if (!cart.customerId) {
      throw new NotFoundError("Cart");
    }
    const items = await this.repository.findCartItems(cart.customerId);

    const normalizedItems = items.map((item) => {
      const unitPrice = normalizeDecimal(item.unitPrice);
      const lineTotal = unitPrice != null ? unitPrice * item.quantity : 0;
      const availability = getAvailability(item.variant);

      return {
        id: item.id,
        product: shapeProduct(item.variant.product),
        variant: shapeVariant(item.variant),
        quantity: item.quantity,
        unitPrice,
        lineTotal,
        availability,
      };
    });

    const totalQuantity = normalizedItems.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0);

    return {
      items: normalizedItems,
      summary: {
        totalItems: normalizedItems.length,
        totalQuantity,
        subtotal,
      },
    };
  }

  async addItem(user: AuthenticatedUser, data: CartAddInput) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const cart = await this.repository.ensureCart(customer.id);
    const variant = await this.repository.findActiveVariantById(data.variantId);

    if (!variant) {
      throw new NotFoundError("Variant");
    }

    const inventoryQuantity = variant.inventory?.quantity ?? 0;
    if (inventoryQuantity < data.quantity) {
      throw new ConflictError("Insufficient inventory for requested quantity");
    }

    const existingItem = await this.repository.findCartItemByVariant(cart.id, data.variantId);
    if (existingItem) {
      const nextQuantity = existingItem.quantity + data.quantity;
      if (nextQuantity > inventoryQuantity) {
        throw new ConflictError("Insufficient inventory for requested quantity");
      }

      const updated = await this.repository.updateCartItem(cart.id, existingItem.id, nextQuantity, variant.price);
      return this.shapeCartItem(updated);
    }

    const created = await this.repository.createCartItem(cart.id, data.variantId, data.quantity, variant.price);
    return this.shapeCartItem(created);
  }

  async updateItem(user: AuthenticatedUser, itemId: string, data: CartUpdateInput) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const cart = await this.repository.ensureCart(customer.id);
    const existing = await this.repository.findCartItemById(cart.id, itemId);

    if (!existing) {
      throw new NotFoundError("Cart item");
    }

    if (data.quantity === 0) {
      const removedCount = await this.repository.removeCartItem(cart.id, itemId);
      if (removedCount === 0) {
        throw new NotFoundError("Cart item");
      }

      return { deleted: true };
    }

    const inventoryQuantity = existing.variant.inventory?.quantity ?? 0;
    if (inventoryQuantity < data.quantity) {
      throw new ConflictError("Insufficient inventory for requested quantity");
    }

    const updated = await this.repository.updateCartItem(cart.id, itemId, data.quantity, existing.variant.price);
    return this.shapeCartItem(updated);
  }

  async removeItem(user: AuthenticatedUser, itemId: string) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const cart = await this.repository.ensureCart(customer.id);
    const removedCount = await this.repository.removeCartItem(cart.id, itemId);

    if (removedCount === 0) {
      throw new NotFoundError("Cart item");
    }

    return { deleted: true };
  }

  async clearCart(user: AuthenticatedUser) {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    const cart = await this.repository.ensureCart(customer.id);
    await this.repository.removeAllCartItems(cart.id);
    return { deleted: true };
  }

  private shapeCartItem(item: Awaited<ReturnType<CartRepository["createCartItem"]>> | Awaited<ReturnType<CartRepository["updateCartItem"]>> | Awaited<ReturnType<CartRepository["findCartItemById"]>> extends infer T ? NonNullable<T> : never) {
    const unitPrice = normalizeDecimal(item.variant.price);
    const lineTotal = unitPrice != null ? unitPrice * item.quantity : 0;
    const availability = getAvailability(item.variant);

    return {
      id: item.id,
      product: shapeProduct(item.variant.product),
      variant: shapeVariant(item.variant),
      quantity: item.quantity,
      unitPrice,
      lineTotal,
      availability,
    };
  }
}
