import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { OrderService } from "@/services/order.service";
import { orderCreateSchema, orderQuerySchema } from "@/validators/order.validators";
import { validateBody, validateQuery } from "@/validators/validate";

const orderService = new OrderService();

export const GET = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const query = validateQuery(orderQuerySchema, request.nextUrl.searchParams);
    const result = await orderService.listCustomerOrders(user, query);
    return ApiResponse.success(result.items, {
      status: 200,
      meta: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    });
  }),
);

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(orderCreateSchema, request);
    const order = await orderService.createOrder(user, data);
    return ApiResponse.created(order);
  }),
);
