import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { ShipmentService } from '@/services/shipment.service';
import { adminShipmentUpdateSchema } from '@/validators/shipment.validators';
import { validate, validateBody } from '@/validators/validate';
import { uuidSchema } from '@/validators/common.validators';
import type { NextRequest } from 'next/server';

const shipmentService = new ShipmentService();

function getOrderId(request: NextRequest) {
  const id = request.nextUrl.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
  return validate(uuidSchema, id);
}

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const orderId = getOrderId(request);
    const shipment = await shipmentService.getShipmentForOrder(user, orderId);
    return ApiResponse.success(shipment);
  })
);

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const orderId = getOrderId(request);
    const data = await validateBody(adminShipmentUpdateSchema, request);
    const shipment = await shipmentService.updateShipmentForOrder(user, orderId, data);
    return ApiResponse.success(shipment);
  })
);
