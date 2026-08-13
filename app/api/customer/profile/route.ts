import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withAuthGuard } from "@/lib/auth/rbac";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { CustomerService } from "@/services/customer.service";
import { customerProfileUpdateSchema } from "@/validators/customer.validators";
import { validateBody } from "@/validators/validate";

const customerService = new CustomerService();

export const GET = withErrorHandling(
  withAuthGuard(async (_request: NextRequest, _context: unknown, user) => {
    const profile = await customerService.getProfile(user);
    return ApiResponse.success(profile);
  }),
);

export const PATCH = withErrorHandling(
  withAuthGuard(async (request: NextRequest, _context: unknown, user) => {
    const data = await validateBody(customerProfileUpdateSchema, request);
    const profile = await customerService.updateProfile(user, data);
    return ApiResponse.success(profile);
  }),
);
