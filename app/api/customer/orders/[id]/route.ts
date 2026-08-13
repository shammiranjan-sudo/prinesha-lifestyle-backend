import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { OrderService } from "@/services/order.service";

const orderService = new OrderService();

export const GET = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const orderId = _request.nextUrl.pathname.split("/").filter(Boolean).pop() ?? "";
    const order = await orderService.getCustomerOrder(user, orderId);
    return ApiResponse.success(order);
  }),
);
