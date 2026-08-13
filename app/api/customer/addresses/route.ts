import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CustomerService } from "@/services/customer.service";
import { customerAddressCreateSchema } from "@/validators/customer.validators";
import { validateBody } from "@/validators/validate";

const customerService = new CustomerService();

export const GET = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const addresses = await customerService.listAddresses(user);
    return ApiResponse.success(addresses);
  }),
);

export const POST = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(customerAddressCreateSchema, request);
    const address = await customerService.createAddress(user, data);
    return ApiResponse.created(address);
  }),
);
