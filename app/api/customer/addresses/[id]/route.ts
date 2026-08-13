import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CustomerService } from "@/services/customer.service";
import { customerAddressIdSchema, customerAddressUpdateSchema } from "@/validators/customer.validators";
import { validate, validateBody } from "@/validators/validate";

const customerService = new CustomerService();

function getAddressId(request: NextRequest) {
  const id = request.nextUrl.pathname.split("/").pop();
  return validate(customerAddressIdSchema, id);
}

export const GET = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const id = getAddressId(request);
    const address = await customerService.getAddress(user, id);
    return ApiResponse.success(address);
  }),
);

export const PATCH = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const id = getAddressId(request);
    const data = await validateBody(customerAddressUpdateSchema, request);
    const address = await customerService.updateAddress(user, id, data);
    return ApiResponse.success(address);
  }),
);

export const DELETE = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const id = getAddressId(request);
    const result = await customerService.deleteAddress(user, id);
    return ApiResponse.success(result);
  }),
);
