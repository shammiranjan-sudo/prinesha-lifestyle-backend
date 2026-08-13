import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { InventoryService } from '@/services/inventory.service';
import { inventoryQuerySchema, inventoryVariantIdSchema } from '@/validators/inventory.validators';
import { validate, validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const inventoryService = new InventoryService();

function getVariantId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
  return validate(inventoryVariantIdSchema, id);
}

/** Stock-movement history for a variant — reservations, releases, sales,
 * restocks, and manual adjustments are all `InventoryTransaction` rows here,
 * distinguished by `type`. */
export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const variantId = getVariantId(request);
    const query = validateQuery(inventoryQuerySchema, request.nextUrl.searchParams);
    const result = await inventoryService.listTransactions(user, variantId, query);
    return ApiResponse.success(result.items, {
      status: 200,
      meta: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    });
  })
);
