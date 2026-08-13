import type { NextRequest, NextResponse } from "next/server";
import { ERROR_CODES, HTTP_STATUS, ROLES, type Role } from "@/constants";
import { auth } from "@/lib/auth/auth";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { ApiResponse } from "@/lib/http/api-response";
import type { AuthenticatedUser } from "@/types";
import { hasMinimumRole } from "@/utils/rbac.utils";

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await auth();
  if (!session?.user) {
    return null;
  }

  return {
    id: session.user.id,
    role: session.user.role,
    email: session.user.email ?? "",
  };
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export async function requireMinimumRole(minimumRole: Role = ROLES.CUSTOMER): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  if (!hasMinimumRole(user.role, minimumRole)) {
    throw new ForbiddenError();
  }
  return user;
}

export function unauthorizedApiResponse(message = "Authentication required"): NextResponse {
  return ApiResponse.error({
    status: HTTP_STATUS.UNAUTHORIZED,
    code: ERROR_CODES.UNAUTHORIZED,
    message,
  });
}

export function forbiddenApiResponse(message = "You do not have permission to perform this action"): NextResponse {
  return ApiResponse.error({
    status: HTTP_STATUS.FORBIDDEN,
    code: ERROR_CODES.FORBIDDEN,
    message,
  });
}

export function withAuthGuard<TContext = unknown>(
  handler: (request: NextRequest, context: TContext, user: AuthenticatedUser) => Promise<NextResponse> | NextResponse,
): (request: NextRequest, context: TContext) => Promise<NextResponse> {
  return async (request, context) => {
    const user = await requireAuthenticatedUser();
    return handler(request, context, user);
  };
}

export function withRoleGuard<TContext = unknown>(
  minimumRole: Role,
  handler: (request: NextRequest, context: TContext, user: AuthenticatedUser) => Promise<NextResponse> | NextResponse,
): (request: NextRequest, context: TContext) => Promise<NextResponse> {
  return async (request, context) => {
    const user = await requireMinimumRole(minimumRole);
    return handler(request, context, user);
  };
}
