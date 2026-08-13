import { prisma } from '@/lib/db/prisma';
import { ConflictError, NotFoundError } from '@/lib/errors';
import type { InventoryTransactionType, Prisma } from '@prisma/client';

const variantSummarySelect = {
  id: true,
  name: true,
  sku: true,
  price: true,
  product: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.ProductVariantSelect;

export class InventoryRepository {
  async listInventory(page: number, pageSize: number, where: Prisma.InventoryWhereInput = {}) {
    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      prisma.inventory.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: pageSize,
        include: { variant: { select: variantSummarySelect } },
      }),
      prisma.inventory.count({ where }),
    ]);

    return { items, total };
  }

  async getInventoryByVariantId(variantId: string) {
    return prisma.inventory.findUnique({
      where: { variantId },
      include: { variant: { select: variantSummarySelect } },
    });
  }

  async listTransactionsForVariant(variantId: string, page: number, pageSize: number) {
    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      prisma.inventoryTransaction.findMany({
        where: { variantId },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: pageSize,
      }),
      prisma.inventoryTransaction.count({ where: { variantId } }),
    ]);

    return { items, total };
  }

  /**
   * The only admin-facing path that may change `Inventory.quantity`.
   * Atomically applies the delta — conditionally, via `updateMany` +
   * `quantity: { gte }`, the same concurrency-safe pattern
   * `OrderRepository.reserveInventory` uses, so a negative-delta adjustment
   * can never drive stock below zero even under concurrent requests — and
   * writes the `InventoryTransaction` ledger row in the same DB transaction.
   * There is no other way to change this column from the admin surface.
   */
  async adjustInventory(
    variantId: string,
    data: {
      type: InventoryTransactionType;
      quantityDelta: number;
      reason: string;
      actorUserId: string;
    }
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.inventory.findUnique({ where: { variantId } });
      if (!existing) {
        throw new NotFoundError('Inventory');
      }

      if (data.quantityDelta < 0) {
        const result = await tx.inventory.updateMany({
          where: { variantId, quantity: { gte: -data.quantityDelta } },
          data: { quantity: { increment: data.quantityDelta } },
        });
        if (result.count !== 1) {
          throw new ConflictError('Adjustment would result in negative inventory');
        }
      } else {
        await tx.inventory.update({
          where: { variantId },
          data: { quantity: { increment: data.quantityDelta } },
        });
      }

      const updated = await tx.inventory.findUniqueOrThrow({
        where: { variantId },
        include: { variant: { select: variantSummarySelect } },
      });

      const transaction = await tx.inventoryTransaction.create({
        data: {
          variant: { connect: { id: variantId } },
          type: data.type,
          quantityDelta: data.quantityDelta,
          quantityAfter: updated.quantity,
          user: { connect: { id: data.actorUserId } },
          note: data.reason,
        },
      });

      return { inventory: updated, transaction };
    });
  }
}
