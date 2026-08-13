import { ROLES } from '@/constants';
import { ForbiddenError, NotFoundError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { InventoryRepository } from '@/repositories/inventory.repository';
import type { AuthenticatedUser } from '@/types';
import type { InventoryAdjustInput, InventoryQueryInput } from '@/validators/inventory.validators';
import type { Prisma } from '@prisma/client';

const log = createLogger('service:inventory');

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function shapeInventory(inventory: {
  id: string;
  variantId: string;
  quantity: number;
  warehouse: string | null;
  createdAt: Date;
  updatedAt: Date;
  variant: {
    id: string;
    name: string;
    sku: string;
    price: Prisma.Decimal | number;
    product: { id: string; name: string; slug: string };
  };
}) {
  return {
    id: inventory.id,
    variantId: inventory.variantId,
    quantity: inventory.quantity,
    warehouse: inventory.warehouse,
    createdAt: inventory.createdAt,
    updatedAt: inventory.updatedAt,
    variant: {
      id: inventory.variant.id,
      name: inventory.variant.name,
      sku: inventory.variant.sku,
      price: normalizeDecimal(inventory.variant.price),
      product: inventory.variant.product,
    },
  };
}

/**
 * Admin inventory visibility and manual stock adjustments. The one hard
 * rule enforced throughout: `Inventory.quantity` may never change without a
 * matching `InventoryTransaction` row recording who changed it, by how
 * much, why, and what the resulting quantity was —
 * `InventoryRepository.adjustInventory` is the only write path and always
 * writes both atomically.
 */
export class InventoryService {
  private readonly repository = new InventoryRepository();

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  async listInventory(user: AuthenticatedUser, query: InventoryQueryInput) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.InventoryWhereInput = {};
    if (query.lowStockThreshold !== undefined) {
      where.quantity = { lte: query.lowStockThreshold };
    }
    if (query.search) {
      where.variant = {
        OR: [
          { sku: { contains: query.search, mode: 'insensitive' } },
          { name: { contains: query.search, mode: 'insensitive' } },
          { product: { name: { contains: query.search, mode: 'insensitive' } } },
        ],
      };
    }

    const result = await this.repository.listInventory(page, pageSize, where);
    return {
      items: result.items.map(shapeInventory),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async getInventory(user: AuthenticatedUser, variantId: string) {
    this.assertAdmin(user);
    const inventory = await this.repository.getInventoryByVariantId(variantId);
    if (!inventory) {
      throw new NotFoundError('Inventory');
    }

    const transactions = await this.repository.listTransactionsForVariant(variantId, 1, 20);

    return {
      ...shapeInventory(inventory),
      recentTransactions: transactions.items,
    };
  }

  async listTransactions(user: AuthenticatedUser, variantId: string, query: InventoryQueryInput) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const result = await this.repository.listTransactionsForVariant(variantId, page, pageSize);
    return {
      items: result.items,
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async adjustInventory(user: AuthenticatedUser, variantId: string, input: InventoryAdjustInput) {
    this.assertAdmin(user);

    const { inventory, transaction } = await this.repository.adjustInventory(variantId, {
      type: input.type,
      quantityDelta: input.quantityDelta,
      reason: input.reason,
      actorUserId: user.id,
    });

    log.info(
      { variantId, type: input.type, quantityDelta: input.quantityDelta, actorId: user.id },
      'Admin adjusted inventory'
    );

    return {
      inventory: shapeInventory(inventory),
      transaction,
    };
  }
}
