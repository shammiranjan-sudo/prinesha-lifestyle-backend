import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { PaymentService } from "@/services/payment.service";

const paymentService = new PaymentService();

export const GET = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const paymentId = request.nextUrl.pathname.split("/").filter(Boolean).pop() ?? "";
    const payment = await paymentService.getPayment(user, paymentId);
    return ApiResponse.success(payment);
  }),
);
