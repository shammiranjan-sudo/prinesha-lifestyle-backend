import type { NextRequest } from "next/server";
import type { NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth/guards";
import type { Role } from "@/constants";
import type { AuthenticatedUser } from "@/types";

type AuthedRouteHandler<TContext = unknown> = (
  request: NextRequest,
  context: TContext,
  user: AuthenticatedUser,
) => Promise<NextResponse> | NextResponse;

type RouteHandler<TContext = unknown> = (
  request: NextRequest,
  context: TContext,
) => Promise<NextResponse> | NextResponse;

/**
 * Requires an authenticated session before invoking `handler`, injecting
 * the resolved `AuthenticatedUser` as a third argument. Throws
 * `UnauthorizedError` (translated to a 401 by `withErrorHandling`) when
 * there is no session — compose the two together:
 *
 *   export const GET = withErrorHandling(withAuth(async (req, ctx, user) => { ... }));
 */
export function withAuth<TContext = unknown>(
  handler: AuthedRouteHandler<TContext>,
): RouteHandler<TContext> {
  return async (request, context) => {
    const user = await requireAuth();
    return handler(request, context, user);
  };
}

/** Same as `withAuth`, additionally enforcing a minimum RBAC role. */
export function withRole<TContext = unknown>(
  minimum: Role,
  handler: AuthedRouteHandler<TContext>,
): RouteHandler<TContext> {
  return async (request, context) => {
    const user = await requireRole(minimum);
    return handler(request, context, user);
  };
}
