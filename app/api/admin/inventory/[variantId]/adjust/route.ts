import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { InventoryService } from '@/services/inventory.service';
import { inventoryAdjustSchema, inventoryVariantIdSchema } from '@/validators/inventory.validators';
import { validate, validateBody } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const inventoryService = new InventoryService();

function getVariantId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
  return validate(inventoryVariantIdSchema, id);
}

/**
 * The single explicit-adjustment operation covering both "restock" and
 * general manual correction (distinguished by `type` in the body) — see
 * `InventoryRepository.adjustInventory`, the only path that may change
 * `Inventory.quantity`, which always writes a matching
 * `InventoryTransaction` in the same DB transaction.
 */
export const POST = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const variantId = getVariantId(request);
    const data = await validateBody(inventoryAdjustSchema, request);
    const result = await inventoryService.adjustInventory(user, variantId, data);
    return ApiResponse.success(result);
  })
);
