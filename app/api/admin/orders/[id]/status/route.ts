import { ROLES } from "@/constants";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { withRoleGuard } from "@/lib/auth/rbac";
import { OrderService } from "@/services/order.service";
import { adminOrderStatusUpdateSchema } from "@/validators/order.validators";
import { validateBody } from "@/validators/validate";
import type { NextRequest } from "next/server";

const orderService = new OrderService();

export const PATCH = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(adminOrderStatusUpdateSchema, request);
    const orderId = request.nextUrl.pathname.split("/").filter(Boolean).slice(-2, -1)[0] ?? "";
    const order = await orderService.updateAdminOrderStatus(user, orderId, data);
    return ApiResponse.success(order);
  }),
);
