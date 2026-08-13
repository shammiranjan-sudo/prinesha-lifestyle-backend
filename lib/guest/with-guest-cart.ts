import type { NextRequest, NextResponse } from 'next/server';
import {
  generateGuestCartToken,
  getGuestCartToken,
  setGuestCartTokenCookie,
} from '@/lib/guest/guest-cart-token';

/**
 * Resolves the caller's guest cart token before invoking `handler`, minting
 * a fresh one and attaching it to the response cookie when the request has
 * none yet. Mirrors `withAuthGuard`/`withRoleGuard` in `lib/auth/rbac.ts` —
 * the guest-identity equivalent of resolving a session.
 */
export function withGuestCart<TContext = unknown>(
  handler: (
    request: NextRequest,
    context: TContext,
    guestToken: string
  ) => Promise<NextResponse> | NextResponse
): (request: NextRequest, context: TContext) => Promise<NextResponse> {
  return async (request, context) => {
    const existingToken = getGuestCartToken(request);
    const token = existingToken ?? generateGuestCartToken();

    const response = await handler(request, context, token);

    if (!existingToken) {
      setGuestCartTokenCookie(response, token);
    }

    return response;
  };
}
