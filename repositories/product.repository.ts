import { prisma } from '@/lib/db/prisma';
import { BaseRepository } from '@/repositories/base.repository';
import { ConflictError } from '@/lib/errors';
import type { Prisma } from '@prisma/client';

type ProductRecord = Prisma.ProductGetPayload<{}>;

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

export class ProductRepository extends BaseRepository<
  ProductRecord,
  Prisma.ProductWhereUniqueInput,
  Prisma.ProductWhereInput,
  Prisma.ProductCreateInput,
  Prisma.ProductUpdateInput
> {
  constructor() {
    super(prisma.product, 'Product');
  }

  async createWithRelations(
    input: Prisma.ProductCreateInput,
    variants: ProductVariantPersistenceInput[] = []
  ): Promise<ProductRecord> {
    return prisma.$transaction(async (tx) => {
      const created = await tx.product.create({ data: input });

      for (const variant of variants) {
        const createdVariant = await tx.productVariant.create({
          data: {
            name: variant.name,
            sku: variant.sku,
            price: variant.price,
            weight: variant.weight ?? undefined,
            metadata: variant.metadata ?? undefined,
            product: { connect: { id: created.id } },
            inventory: variant.inventory
              ? {
                  create: {
                    quantity: variant.inventory.quantity ?? 0,
                    warehouse: variant.inventory.warehouse ?? null,
                  },
                }
              : undefined,
          },
        });

        if (variant.images?.length) {
          await tx.productImage.createMany({
            data: variant.images.map((image) => ({
              productId: created.id,
              productVariantId: createdVariant.id,
              url: image.url,
              altText: image.altText ?? null,
              isPrimary: image.isPrimary ?? false,
              displayOrder: image.displayOrder ?? 0,
            })),
          });
        }
      }

      return created;
    });
  }

  /**
   * Upserts variants by SKU rather than deleting and recreating them.
   *
   * This used to `deleteMany` every existing variant before recreating the
   * submitted list — which throws a foreign-key violation the moment *any*
   * order has ever referenced one of those variants (`OrderItem.variant`
   * has no cascade, by design, so order history can't silently vanish), and
   * even when it didn't throw, it destroyed the variant's `Inventory`
   * history and its identity (a new row/id) for no reason. Submitted
   * variants are now matched by `sku`: an existing SKU belonging to *this*
   * product is updated in place (inventory upserted, new images appended);
   * a new SKU is created; a SKU already used by a *different* product is
   * rejected as a conflict. Omitted variants are left untouched — this is
   * not a full-replace operation, and there is deliberately no variant
   * *deletion* path here (a variant with order history should be archived
   * via the product's own `deletedAt`, not removed out from under those
   * orders).
   */
  async updateWithRelations(
    where: Prisma.ProductWhereUniqueInput,
    input: Prisma.ProductUpdateInput,
    variants?: ProductVariantPersistenceInput[]
  ): Promise<ProductRecord> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where, data: input });

      if (variants !== undefined) {
        for (const variant of variants) {
          const existingVariant = await tx.productVariant.findUnique({
            where: { sku: variant.sku },
          });

          if (existingVariant && existingVariant.productId !== updated.id) {
            throw new ConflictError(`SKU "${variant.sku}" is already in use by another product`);
          }

          if (existingVariant) {
            await tx.productVariant.update({
              where: { id: existingVariant.id },
              data: {
                name: variant.name,
                price: variant.price,
                weight: variant.weight ?? undefined,
                metadata: variant.metadata ?? undefined,
              },
            });

            if (variant.inventory) {
              await tx.inventory.upsert({
                where: { variantId: existingVariant.id },
                create: {
                  variant: { connect: { id: existingVariant.id } },
                  quantity: variant.inventory.quantity ?? 0,
                  warehouse: variant.inventory.warehouse ?? null,
                },
                update: {
                  quantity: variant.inventory.quantity ?? undefined,
                  warehouse: variant.inventory.warehouse ?? undefined,
                },
              });
            }

            if (variant.images?.length) {
              await tx.productImage.createMany({
                data: variant.images.map((image) => ({
                  productId: updated.id,
                  productVariantId: existingVariant.id,
                  url: image.url,
                  altText: image.altText ?? null,
                  isPrimary: image.isPrimary ?? false,
                  displayOrder: image.displayOrder ?? 0,
                })),
              });
            }

            continue;
          }

          const createdVariant = await tx.productVariant.create({
            data: {
              name: variant.name,
              sku: variant.sku,
              price: variant.price,
              weight: variant.weight ?? undefined,
              metadata: variant.metadata ?? undefined,
              product: { connect: { id: updated.id } },
              inventory: variant.inventory
                ? {
                    create: {
                      quantity: variant.inventory.quantity ?? 0,
                      warehouse: variant.inventory.warehouse ?? null,
                    },
                  }
                : undefined,
            },
          });

          if (variant.images?.length) {
            await tx.productImage.createMany({
              data: variant.images.map((image) => ({
                productId: updated.id,
                productVariantId: createdVariant.id,
                url: image.url,
                altText: image.altText ?? null,
                isPrimary: image.isPrimary ?? false,
                displayOrder: image.displayOrder ?? 0,
              })),
            });
          }
        }
      }

      return updated;
    });
  }
}
