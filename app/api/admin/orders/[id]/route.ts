import { ROLES } from "@/constants";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { withRoleGuard } from "@/lib/auth/rbac";
import { OrderService } from "@/services/order.service";
import type { NextRequest } from "next/server";

const orderService = new OrderService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (_request: NextRequest, _context: unknown, user) => {
    const orderId = _request.nextUrl.pathname.split("/").filter(Boolean).pop() ?? "";
    const order = await orderService.getAdminOrder(user, orderId);
    return ApiResponse.success(order);
  }),
);
