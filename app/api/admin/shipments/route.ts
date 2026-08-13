import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { ShipmentService } from '@/services/shipment.service';
import { shipmentQuerySchema } from '@/validators/shipment.validators';
import { validateQuery } from '@/validators/validate';
import type { NextRequest } from 'next/server';

const shipmentService = new ShipmentService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const query = validateQuery(shipmentQuerySchema, request.nextUrl.searchParams);
    const result = await shipmentService.listShipments(user, query);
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
