import { Redis } from '@upstash/redis';
import { appConfig } from '@/config/app.config';
import { ServiceUnavailableError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';

const log = createLogger('rate-limit');

/**
 * Shared, cross-instance rate-limit store (Upstash Redis over REST — no
 * persistent connection, safe to call from a Node.js serverless function on
 * every invocation). Replaces the old in-memory `Map`, which gave every
 * Vercel instance/cold start its own independent counter and effectively
 * provided no real limit under horizontal scaling.
 *
 * Lazily constructed so a deployment without Upstash configured (e.g. local
 * dev) doesn't crash at import time — see `enforceRateLimit` below for what
 * happens when it's actually used without credentials.
 */
let redis: Redis | undefined;

function getRedis(): Redis {
  if (!appConfig.upstash.redisUrl || !appConfig.upstash.redisToken) {
    throw new ServiceUnavailableError('Rate limiting is not configured');
  }
  if (!redis) {
    redis = new Redis({
      url: appConfig.upstash.redisUrl,
      token: appConfig.upstash.redisToken,
    });
  }
  return redis;
}

const KEY_PREFIX = 'ratelimit:';

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter. Same signature and return shape as the
 * original in-memory version (now async) so existing callers only need an
 * added `await` — no other change to their control flow.
 *
 * Fails CLOSED: if Upstash is unconfigured or unreachable, this throws
 * `ServiceUnavailableError` (503, `SERVICE_UNAVAILABLE`) instead of
 * silently allowing the request through — for the security-sensitive
 * endpoints this guards (auth, checkout, payments), an infrastructure
 * outage should not become an open door. `withErrorHandling` /
 * `handleApiError` turn this into a clean, generic 503 response; no
 * Redis/infrastructure detail is ever exposed to the client.
 */
export async function enforceRateLimit(
  key: string,
  limit = 5,
  windowMs = 1000 * 60 * 60
): Promise<RateLimitResult> {
  const redisKey = `${KEY_PREFIX}${key}`;

  try {
    const client = getRedis();
    const count = await client.incr(redisKey);
    if (count === 1) {
      await client.pexpire(redisKey, windowMs);
    }

    if (count > limit) {
      const pttl = await client.pttl(redisKey);
      const resetAt = Date.now() + (pttl > 0 ? pttl : windowMs);
      return { ok: false, remaining: 0, resetAt };
    }

    return { ok: true, remaining: Math.max(0, limit - count), resetAt: Date.now() + windowMs };
  } catch (error) {
    if (error instanceof ServiceUnavailableError) throw error;
    log.error({ err: error }, 'Rate limiter backend unavailable');
    throw new ServiceUnavailableError('Rate limiting is temporarily unavailable');
  }
}

/**
 * Derives the client IP for rate-limit keys and login-audit fields.
 *
 * On Vercel, the platform's edge network sets `x-forwarded-for` for every
 * request before it reaches this Node.js function; by convention the first
 * (leftmost) entry in that comma-separated list is the connecting client,
 * with any subsequent hops appended after it. Previously every call site
 * used the raw, unparsed header value (a full multi-hop string, or
 * whatever a caller sent) as an opaque key — this centralizes correct
 * extraction in one place instead of eleven duplicated copies.
 *
 * This still assumes Vercel's edge is the sole ingress; it is not a
 * substitute for a trusted-proxy allowlist if this app is ever exposed
 * through a different or additional front door.
 *
 * Typed as the base `Request` (which `NextRequest` extends) rather than
 * `NextRequest` specifically, since NextAuth's `authorize(credentials,
 * request)` callback — one of this function's callers, in
 * `lib/auth/auth.ts` — hands back a plain `Request`, not a `NextRequest`.
 */
export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get('x-real-ip');
  if (realIp?.trim()) return realIp.trim();

  return 'unknown';
}
