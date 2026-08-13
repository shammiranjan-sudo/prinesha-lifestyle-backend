import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { InventoryService } from '@/services/inventory.service';
import { inventoryVariantIdSchema } from '@/validators/inventory.validators';
import { validate } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const inventoryService = new InventoryService();

function getVariantId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').filter(Boolean).pop();
  return validate(inventoryVariantIdSchema, id);
}

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const variantId = getVariantId(request);
    const inventory = await inventoryService.getInventory(user, variantId);
    return ApiResponse.success(inventory);
  })
);
