import { ApiResponse } from '@/lib/http/api-response';
import { withAuthGuard } from '@/lib/auth/rbac';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { REFRESH_TOKEN_COOKIE_NAME, REFRESH_TOKEN_COOKIE_PATH } from '@/lib/auth/cookies';
import { appConfig } from '@/config/app.config';
import { SessionService } from '@/services/session.service';

const sessionService = new SessionService();

/**
 * Issues a refresh token bound to the caller's current, already-validated
 * `LoginSession` (an authenticated session is required to call this at
 * all). The raw token is returned exactly once, as an httpOnly cookie
 * scoped to `/api/auth` — from here on, `POST /api/auth/refresh` is how
 * it's used and rotated.
 */
export const POST = withErrorHandling(
  withAuthGuard(async (_request, _context, user) => {
    const session = await sessionService.validateLoginSession(user.loginSessionToken);
    const issued = await sessionService.issueRefreshToken(user.id, session.id);

    const response = ApiResponse.created({ expiresAt: issued.expiresAt });
    response.cookies.set({
      name: REFRESH_TOKEN_COOKIE_NAME,
      value: issued.raw,
      httpOnly: true,
      secure: appConfig.auth.useSecureCookies,
      sameSite: 'lax',
      path: REFRESH_TOKEN_COOKIE_PATH,
      maxAge: Math.max(0, Math.floor((issued.expiresAt.getTime() - Date.now()) / 1000)),
    });

    return response;
  })
);
