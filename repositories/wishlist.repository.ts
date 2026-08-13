import { ProductStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { createLogger } from "@/lib/logger";

const log = createLogger("repository:wishlist");

const productImageSelect = {
  id: true,
  url: true,
  altText: true,
  isPrimary: true,
  displayOrder: true,
  productVariantId: true,
} satisfies Prisma.ProductImageSelect;

const wishlistItemSelect = {
  id: true,
  createdAt: true,
  updatedAt: true,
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
        select: productImageSelect,
      },
      variants: {
        orderBy: [{ createdAt: "asc" }],
        select: {
          id: true,
          name: true,
          price: true,
          inventory: {
            select: {
              quantity: true,
            },
          },
          images: {
            where: { deletedAt: null },
            orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
            select: productImageSelect,
          },
        },
      },
    },
  },
} satisfies Prisma.WishlistItemSelect;

const activeProductSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  variants: {
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      price: true,
      inventory: {
        select: {
          quantity: true,
        },
      },
      images: {
        where: { deletedAt: null },
        orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
        select: productImageSelect,
      },
    },
  },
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
    select: productImageSelect,
  },
} satisfies Prisma.ProductSelect;

type WishlistItemRecord = Prisma.WishlistItemGetPayload<{ select: typeof wishlistItemSelect }>;
type ActiveProductRecord = Prisma.ProductGetPayload<{ select: typeof activeProductSelect }>;

type WishlistSummary = {
  id: string;
  customerId: string;
};

export class WishlistRepository {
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

  async ensureWishlist(customerId: string): Promise<WishlistSummary> {
    const existing = await prisma.wishlist.findUnique({
      where: { customerId },
      select: { id: true, customerId: true },
    });

    if (existing) {
      return existing;
    }

    return prisma.wishlist.create({
      data: { customerId },
      select: { id: true, customerId: true },
    });
  }

  async findWishlistItems(customerId: string, params: { skip: number; take: number }) {
    log.debug({ customerId, params }, "findWishlistItems");

    const [items, total] = await Promise.all([
      prisma.wishlistItem.findMany({
        where: { wishlist: { customerId } },
        orderBy: [{ createdAt: "desc" }, { updatedAt: "desc" }],
        skip: params.skip,
        take: params.take,
        select: wishlistItemSelect,
      }),
      prisma.wishlistItem.count({
        where: { wishlist: { customerId } },
      }),
    ]);

    return { items, total } satisfies { items: WishlistItemRecord[]; total: number };
  }

  async findActiveProductById(productId: string): Promise<ActiveProductRecord | null> {
    return prisma.product.findFirst({
      where: {
        id: productId,
        deletedAt: null,
        status: ProductStatus.ACTIVE,
      },
      select: activeProductSelect,
    });
  }

  async findExistingProductItem(wishlistId: string, productId: string): Promise<WishlistItemRecord | null> {
    return prisma.wishlistItem.findFirst({
      where: {
        wishlistId,
        productId,
      },
      select: wishlistItemSelect,
    });
  }

  async createWishlistItem(wishlistId: string, productId: string): Promise<WishlistItemRecord> {
    return prisma.wishlistItem.create({
      data: {
        wishlistId,
        productId,
      },
      select: wishlistItemSelect,
    });
  }

  async removeProductFromWishlist(wishlistId: string, productId: string): Promise<number> {
    const result = await prisma.wishlistItem.deleteMany({
      where: {
        wishlistId,
        productId,
      },
    });

    return result.count;
  }
}
