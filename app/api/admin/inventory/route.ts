import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { InventoryService } from '@/services/inventory.service';
import { inventoryQuerySchema } from '@/validators/inventory.validators';
import { validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const inventoryService = new InventoryService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const query = validateQuery(inventoryQuerySchema, request.nextUrl.searchParams);
    const result = await inventoryService.listInventory(user, query);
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
