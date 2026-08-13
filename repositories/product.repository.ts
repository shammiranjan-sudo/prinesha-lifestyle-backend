import { prisma } from "@/lib/db/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { Prisma } from "@prisma/client";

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
    super(prisma.product, "Product");
  }

  async createWithRelations(input: Prisma.ProductCreateInput, variants: ProductVariantPersistenceInput[] = []): Promise<ProductRecord> {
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

  async updateWithRelations(
    where: Prisma.ProductWhereUniqueInput,
    input: Prisma.ProductUpdateInput,
    variants?: ProductVariantPersistenceInput[],
  ): Promise<ProductRecord> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where, data: input });

      if (variants !== undefined) {
        await tx.productVariant.deleteMany({ where: { productId: updated.id } });

        for (const variant of variants) {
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
