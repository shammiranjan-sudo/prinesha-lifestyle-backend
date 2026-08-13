import { ROLES } from "@/constants";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { withRoleGuard } from "@/lib/auth/rbac";
import { ApiResponse } from "@/lib/http/api-response";
import type { NextRequest } from "next/server";

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (_request: NextRequest) => {
    return ApiResponse.success({
      ok: true,
      message: "Admin access granted",
    });
  }),
);
