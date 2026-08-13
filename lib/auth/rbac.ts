import type { NextRequest, NextResponse } from 'next/server';
import { ERROR_CODES, HTTP_STATUS, ROLES, type Role } from '@/constants';
import { auth } from '@/lib/auth/auth';
import { ForbiddenError, UnauthorizedError } from '@/lib/errors';
import { ApiResponse } from '@/lib/http/api-response';
import { SessionService } from '@/services/session.service';
import type { AuthenticatedUser } from '@/types';
import { hasMinimumRole } from '@/utils/rbac.utils';

const sessionService = new SessionService();

/**
 * Resolves the caller's identity — and, unlike a bare `auth()` call, also
 * enforces server-side session revocation. Auth.js's JWT is otherwise
 * stateless: a stolen or "logged out" JWT would remain valid until its own
 * expiry with no way to intervene. `session.user.loginSessionToken` (set at
 * login, see `lib/auth/auth.ts`) is checked against the `LoginSession` row
 * it references on every call — revoked, expired, or missing all fail
 * closed to "not authenticated", never partially trusted.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await auth();
  if (!session?.user) {
    return null;
  }

  if (!session.user.loginSessionToken) {
    return null;
  }

  try {
    await sessionService.validateLoginSession(session.user.loginSessionToken);
  } catch {
    return null;
  }

  return {
    id: session.user.id,
    role: session.user.role,
    email: session.user.email ?? '',
    loginSessionToken: session.user.loginSessionToken,
  };
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export async function requireMinimumRole(
  minimumRole: Role = ROLES.CUSTOMER
): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  if (!hasMinimumRole(user.role, minimumRole)) {
    throw new ForbiddenError();
  }
  return user;
}

export function unauthorizedApiResponse(message = 'Authentication required'): NextResponse {
  return ApiResponse.error({
    status: HTTP_STATUS.UNAUTHORIZED,
    code: ERROR_CODES.UNAUTHORIZED,
    message,
  });
}

export function forbiddenApiResponse(
  message = 'You do not have permission to perform this action'
): NextResponse {
  return ApiResponse.error({
    status: HTTP_STATUS.FORBIDDEN,
    code: ERROR_CODES.FORBIDDEN,
    message,
  });
}

export function withAuthGuard<TContext = unknown>(
  handler: (
    request: NextRequest,
    context: TContext,
    user: AuthenticatedUser
  ) => Promise<NextResponse> | NextResponse
): (request: NextRequest, context: TContext) => Promise<NextResponse> {
  return async (request, context) => {
    const user = await requireAuthenticatedUser();
    return handler(request, context, user);
  };
}

export function withRoleGuard<TContext = unknown>(
  minimumRole: Role,
  handler: (
    request: NextRequest,
    context: TContext,
    user: AuthenticatedUser
  ) => Promise<NextResponse> | NextResponse
): (request: NextRequest, context: TContext) => Promise<NextResponse> {
  return async (request, context) => {
    const user = await requireMinimumRole(minimumRole);
    return handler(request, context, user);
  };
}
