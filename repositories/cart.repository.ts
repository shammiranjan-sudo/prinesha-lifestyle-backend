import { ProductStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { createLogger } from "@/lib/logger";

const log = createLogger("repository:cart");

const cartItemSelect = {
  id: true,
  quantity: true,
  unitPrice: true,
  createdAt: true,
  updatedAt: true,
  variant: {
    select: {
      id: true,
      name: true,
      sku: true,
      price: true,
      inventory: {
        select: {
          quantity: true,
        },
      },
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          gstRate: true,
          taxInclusive: true,
          brand: {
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
          },
          categories: {
            select: {
              category: {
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
              },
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
            select: {
              id: true,
              url: true,
              altText: true,
              isPrimary: true,
              displayOrder: true,
              productVariantId: true,
            },
          },
        },
      },
      images: {
        where: { deletedAt: null },
        orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          url: true,
          altText: true,
          isPrimary: true,
          displayOrder: true,
          productVariantId: true,
        },
      },
    },
  },
} satisfies Prisma.CartItemSelect;

type CartItemRecord = Prisma.CartItemGetPayload<{ select: typeof cartItemSelect }>;

const cartSelect = {
  id: true,
  customerId: true,
  discountId: true,
  discount: {
    select: {
      id: true,
      code: true,
      type: true,
      amount: true,
      percentage: true,
      active: true,
      startsAt: true,
      endsAt: true,
    },
  },
  expiresAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CartSelect;

type CartRecord = Prisma.CartGetPayload<{ select: typeof cartSelect }>;

export class CartRepository {
  async ensureCustomerForUser(userId: string, email: string): Promise<{ id: string }> {
    return prisma.customer.upsert({
      where: { userId },
      update: {
        email,
        deletedAt: null,
      },
      create: {
        userId,
        email,
      },
      select: { id: true },
    });
  }

  async ensureCart(customerId: string): Promise<CartRecord> {
    const existing = await prisma.cart.findFirst({
      where: { customerId },
      select: cartSelect,
    });

    if (existing) {
      return existing;
    }

    return prisma.cart.create({
      data: { customerId },
      select: cartSelect,
    });
  }

  async findCartItems(customerId: string) {
    log.debug({ customerId }, "findCartItems");

    return prisma.cartItem.findMany({
      where: { cart: { customerId } },
      orderBy: [{ createdAt: "desc" }, { updatedAt: "desc" }],
      select: cartItemSelect,
    });
  }

  async findActiveVariantById(variantId: string) {
    return prisma.productVariant.findFirst({
      where: {
        id: variantId,
        product: {
          deletedAt: null,
          status: ProductStatus.ACTIVE,
        },
      },
      select: {
        id: true,
        name: true,
        sku: true,
        price: true,
        inventory: {
          select: {
            quantity: true,
          },
        },
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            brand: {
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
            },
            categories: {
              select: {
                category: {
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
                },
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
              select: {
                id: true,
                url: true,
                altText: true,
                isPrimary: true,
                displayOrder: true,
                productVariantId: true,
              },
            },
          },
        },
        images: {
          where: { deletedAt: null },
          orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            url: true,
            altText: true,
            isPrimary: true,
            displayOrder: true,
            productVariantId: true,
          },
        },
      },
    });
  }

  async findCartItemById(cartId: string, itemId: string): Promise<CartItemRecord | null> {
    return prisma.cartItem.findFirst({
      where: {
        id: itemId,
        cartId,
      },
      select: cartItemSelect,
    });
  }

  async findCartItemByVariant(cartId: string, variantId: string): Promise<CartItemRecord | null> {
    return prisma.cartItem.findFirst({
      where: {
        cartId,
        variantId,
      },
      select: cartItemSelect,
    });
  }

  async createCartItem(cartId: string, variantId: string, quantity: number, unitPrice: Prisma.Decimal): Promise<CartItemRecord> {
    return prisma.cartItem.create({
      data: {
        cartId,
        variantId,
        quantity,
        unitPrice,
      },
      select: cartItemSelect,
    });
  }

  async updateCartItem(cartId: string, itemId: string, quantity: number, unitPrice: Prisma.Decimal): Promise<CartItemRecord> {
    return prisma.cartItem.update({
      where: {
        id: itemId,
      },
      data: {
        quantity,
        unitPrice,
      },
      select: cartItemSelect,
    });
  }

  async removeCartItem(cartId: string, itemId: string): Promise<number> {
    const result = await prisma.cartItem.deleteMany({
      where: {
        id: itemId,
        cartId,
      },
    });

    return result.count;
  }

  async removeAllCartItems(cartId: string): Promise<number> {
    const result = await prisma.cartItem.deleteMany({
      where: {
        cartId,
      },
    });

    return result.count;
  }

  async findCouponByCode(code: string) {
    return prisma.discount.findFirst({
      where: {
        code: {
          equals: code,
          mode: "insensitive",
        },
        deletedAt: null,
      },
      select: {
        id: true,
        code: true,
        type: true,
        amount: true,
        percentage: true,
        active: true,
        startsAt: true,
        endsAt: true,
      },
    });
  }

  async setCartCoupon(cartId: string, discountId: string | null): Promise<CartRecord> {
    return prisma.cart.update({
      where: { id: cartId },
      data: { discountId },
      select: cartSelect,
    });
  }
}
