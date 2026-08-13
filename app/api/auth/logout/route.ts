import { ApiResponse } from '@/lib/http/api-response';
import { withAuthGuard } from '@/lib/auth/rbac';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { clearAuthCookies } from '@/lib/auth/cookies';
import { SessionService } from '@/services/session.service';

const sessionService = new SessionService();

/**
 * Revokes exactly the caller's current `LoginSession` (and its refresh
 * tokens) — never other sessions for the same user/device. Also clears
 * Auth.js's own session cookies and the refresh-token cookie, so the
 * browser stops presenting credentials that `lib/auth/rbac.ts` would now
 * reject anyway. Idempotent: calling this twice, or with an
 * already-invalid session, still succeeds.
 */
export const POST = withErrorHandling(
  withAuthGuard(async (_request, _context, user) => {
    await sessionService.revokeLoginSessionByRawToken(user.loginSessionToken, 'logout');

    const response = ApiResponse.success({ loggedOut: true });
    clearAuthCookies(response);
    return response;
  })
);
