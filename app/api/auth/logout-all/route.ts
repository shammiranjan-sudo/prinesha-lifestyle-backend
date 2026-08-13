import { ApiResponse } from '@/lib/http/api-response';
import { withAuthGuard } from '@/lib/auth/rbac';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { clearAuthCookies } from '@/lib/auth/cookies';
import { SessionService } from '@/services/session.service';

const sessionService = new SessionService();

/**
 * Revokes every active `LoginSession` (and their refresh tokens) for the
 * caller's account, including the one making this request — a full
 * "sign out everywhere". Works identically for admin/staff/customer
 * accounts; this endpoint only requires authentication, not any particular
 * role, since a user always has authority over their own sessions.
 */
export const POST = withErrorHandling(
  withAuthGuard(async (_request, _context, user) => {
    await sessionService.revokeAllSessionsForUser(user.id, 'logout_all');

    const response = ApiResponse.success({ loggedOut: true });
    clearAuthCookies(response);
    return response;
  })
);
