import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { enforceRateLimit } from '@/lib/rate-limit';
import { ERROR_CODES } from '@/constants/error-codes.constants';
import { UnauthorizedError } from '@/lib/errors';
import { REFRESH_TOKEN_COOKIE_NAME, REFRESH_TOKEN_COOKIE_PATH } from '@/lib/auth/cookies';
import { appConfig } from '@/config/app.config';
import { SessionService } from '@/services/session.service';

const sessionService = new SessionService();

/**
 * Rotates the refresh token in the httpOnly cookie: validates it, revokes
 * it, and issues a replacement bound to the same `LoginSession` — see
 * `SessionService.rotateRefreshToken` for reuse-detection details.
 * Deliberately unauthenticated by session (no `withAuthGuard`): the whole
 * point of a refresh token is to work even when the Auth.js session cookie
 * itself isn't presented or has expired, as long as the underlying
 * `LoginSession` is still valid.
 */
export const POST = withErrorHandling(async (request: NextRequest) => {
  // In-memory, per-instance only — see lib/rate-limit.ts. Not a substitute
  // for distributed rate limiting in a multi-instance deployment.
  const ip =
    request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'unknown';
  const rl = enforceRateLimit(`refresh:${ip}`, 30, 15 * 60 * 1000);
  if (!rl.ok) {
    return ApiResponse.error({
      status: 429,
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests',
    });
  }

  const rawToken = request.cookies.get(REFRESH_TOKEN_COOKIE_NAME)?.value;
  if (!rawToken) {
    throw new UnauthorizedError();
  }

  const rotated = await sessionService.rotateRefreshToken(rawToken);

  const response = ApiResponse.success({ expiresAt: rotated.expiresAt });
  response.cookies.set({
    name: REFRESH_TOKEN_COOKIE_NAME,
    value: rotated.raw,
    httpOnly: true,
    secure: appConfig.auth.useSecureCookies,
    sameSite: 'lax',
    path: REFRESH_TOKEN_COOKIE_PATH,
    maxAge: Math.max(0, Math.floor((rotated.expiresAt.getTime() - Date.now()) / 1000)),
  });

  return response;
});
