import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CustomerService } from "@/services/customer.service";
import { customerAddressIdSchema } from "@/validators/customer.validators";
import { validate } from "@/validators/validate";

const customerService = new CustomerService();

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const id = validate(customerAddressIdSchema, request.nextUrl.pathname.split("/").slice(-2)[0]);
    const address = await customerService.setDefaultShipping(user, id);
    return ApiResponse.success(address);
  }),
);
