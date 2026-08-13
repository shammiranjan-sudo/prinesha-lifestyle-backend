import crypto from 'crypto';
import { SessionRepository } from '@/repositories/session.repository';
import { UnauthorizedError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { appConfig } from '@/config/app.config';

const log = createLogger('service:session');

/** Matches `appConfig.auth.sessionMaxAgeSeconds` (30 days) — a refresh
 * token's lifetime is the same order of magnitude as the session it keeps
 * alive; rotation extends it, so this is a ceiling, not a typical lifespan. */
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** `lastSeenAt` is a DB write on every hit; throttling avoids turning every
 * authenticated request into a write, while still keeping the timestamp
 * meaningfully fresh for the "last activity" the LoginSession model tracks. */
const ACTIVITY_TOUCH_THROTTLE_MS = 5 * 60 * 1000;

function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * `LoginSession.sessionTokenHash` / `RefreshToken.tokenHash` are SHA-256
 * digests, not bcrypt. Both values are already high-entropy random tokens
 * (256 bits from `crypto.randomBytes`), not human-chosen secrets like
 * passwords — their security comes from that entropy, not from a slow,
 * salted hash, and a fast deterministic digest is what makes an indexed
 * O(1) lookup possible on every authenticated request. Using bcrypt here
 * (correct for passwords, wrong for this) would mean scanning and
 * comparing every active row on every request.
 */
function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export interface LoginSessionMetadata {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface RotatedRefreshToken {
  raw: string;
  loginSessionId: string;
  userId: string;
  expiresAt: Date;
}

/**
 * Server-side session/refresh-token architecture layered on top of Auth.js's
 * otherwise-stateless JWT session strategy. Auth.js still issues and
 * validates the session cookie exactly as before (`lib/auth/auth.ts` is
 * unchanged in that respect); this adds the one thing a bare JWT
 * structurally cannot do — real-time revocation — by embedding a
 * `LoginSession` reference in the JWT and checking it against the DB on
 * every authenticated request (`lib/auth/rbac.ts`).
 *
 * Applies identically regardless of role: `authorize()` calls
 * `createLoginSession` for every successful credentials login, admin/staff
 * included. RBAC restrictions are enforced entirely separately, on top of
 * whatever session this layer resolves — this service has no concept of
 * roles at all.
 */
export class SessionService {
  private readonly repository = new SessionRepository();

  /** Called from `authorize()` in `lib/auth/auth.ts` on every successful
   * credentials login. Returns the raw token once — only its hash is ever
   * persisted, so this is the one moment it exists outside the JWT claim it
   * gets embedded into. */
  async createLoginSession(userId: string, metadata: LoginSessionMetadata = {}) {
    const rawSessionToken = generateOpaqueToken();
    const sessionTokenHash = sha256Hex(rawSessionToken);
    const expiresAt = new Date(Date.now() + appConfig.auth.sessionMaxAgeSeconds * 1000);

    const session = await this.repository.createLoginSession({
      userId,
      sessionTokenHash,
      expiresAt,
      ipAddress: metadata.ipAddress ?? null,
      // Defensive cap — user-agent strings are attacker-controlled input and
      // this column isn't unbounded.
      userAgent: metadata.userAgent ? metadata.userAgent.slice(0, 255) : null,
    });

    log.info({ loginSessionId: session.id, userId }, 'Login session created');

    return { id: session.id, rawSessionToken };
  }

  /**
   * The revocation/expiry checkpoint every authenticated request goes
   * through. Fails closed: a missing, revoked, or expired session is
   * indistinguishable from "not authenticated" to the caller — same
   * `UnauthorizedError` either way, so nothing about *why* a session was
   * rejected is observable from outside.
   */
  async validateLoginSession(rawSessionToken: string) {
    const sessionTokenHash = sha256Hex(rawSessionToken);
    const session = await this.repository.findLoginSessionByTokenHash(sessionTokenHash);

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedError();
    }

    if (Date.now() - session.lastSeenAt.getTime() > ACTIVITY_TOUCH_THROTTLE_MS) {
      await this.repository.touchLoginSession(session.id, new Date());
    }

    return session;
  }

  /** Issues a refresh token bound to an already-established, valid
   * `LoginSession`. Starts a fresh rotation `family`. */
  async issueRefreshToken(userId: string, loginSessionId: string) {
    const raw = generateOpaqueToken();
    const tokenHash = sha256Hex(raw);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    const family = crypto.randomUUID();

    const record = await this.repository.createRefreshToken({
      userId,
      loginSessionId,
      tokenHash,
      family,
      expiresAt,
    });

    log.info({ refreshTokenId: record.id, loginSessionId }, 'Refresh token issued');

    return { raw, expiresAt };
  }

  /**
   * Validates and rotates a refresh token in one step, per standard
   * refresh-token-rotation practice: every use immediately invalidates the
   * presented token and replaces it, so a token can only ever be used once
   * in the absence of theft.
   *
   * Reuse detection: if the presented token is found but already
   * `revokedAt` (meaning it was already rotated away — or is being replayed
   * by someone who stole it before the legitimate rotation happened), that
   * is treated as evidence of compromise: the *entire* rotation `family`
   * and the owning `LoginSession` are revoked immediately, forcing
   * re-authentication, rather than silently rejecting just this one call.
   */
  async rotateRefreshToken(rawToken: string): Promise<RotatedRefreshToken> {
    const tokenHash = sha256Hex(rawToken);
    const existing = await this.repository.findRefreshTokenByHash(tokenHash);

    if (!existing) {
      throw new UnauthorizedError();
    }

    if (existing.revokedAt) {
      log.warn(
        {
          refreshTokenId: existing.id,
          family: existing.family,
          loginSessionId: existing.loginSessionId,
        },
        'Refresh token reuse detected — revoking rotation family and login session'
      );

      await this.repository.runInTransaction(async (tx) => {
        await this.repository.revokeRefreshTokenFamily(existing.family, 'reuse_detected', tx);
        await this.repository.revokeLoginSession(existing.loginSessionId, 'reuse_detected', tx);
      });

      throw new UnauthorizedError();
    }

    if (existing.expiresAt < new Date()) {
      throw new UnauthorizedError();
    }

    const session = await this.repository.findLoginSessionById(existing.loginSessionId);
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedError();
    }

    const rawNext = generateOpaqueToken();
    const nextHash = sha256Hex(rawNext);
    const nextExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    const rotated = await this.repository.runInTransaction(async (tx) => {
      const nextToken = await this.repository.createRefreshToken(
        {
          userId: existing.userId,
          loginSessionId: existing.loginSessionId,
          tokenHash: nextHash,
          family: existing.family,
          expiresAt: nextExpiresAt,
        },
        tx
      );

      await this.repository.revokeRefreshToken(
        existing.id,
        { reason: 'rotated', replacedBy: nextToken.id },
        tx
      );
      await this.repository.touchLoginSession(existing.loginSessionId, new Date(), tx);

      return nextToken;
    });

    log.info(
      { refreshTokenId: rotated.id, loginSessionId: rotated.loginSessionId },
      'Refresh token rotated'
    );

    return {
      raw: rawNext,
      loginSessionId: rotated.loginSessionId,
      userId: rotated.userId,
      expiresAt: rotated.expiresAt,
    };
  }

  /**
   * Logout. Revokes exactly the presented `LoginSession` and its refresh
   * tokens — never other sessions for the same user (a logout on one device
   * must not sign the user out everywhere; that's `revokeAllSessionsForUser`).
   * Idempotent: an unknown or already-revoked token is treated as "already
   * logged out", not an error.
   */
  async revokeLoginSessionByRawToken(rawSessionToken: string, reason: string): Promise<void> {
    const sessionTokenHash = sha256Hex(rawSessionToken);
    const session = await this.repository.findLoginSessionByTokenHash(sessionTokenHash);
    if (!session) {
      return;
    }

    await this.repository.runInTransaction(async (tx) => {
      await this.repository.revokeLoginSession(session.id, reason, tx);
      await this.repository.revokeRefreshTokensForSession(session.id, reason, tx);
    });

    log.info({ loginSessionId: session.id, reason }, 'Login session revoked');
  }

  /** Logout-all. Revokes every active `LoginSession` (and their refresh
   * tokens) for a user, optionally sparing the caller's own current session. */
  async revokeAllSessionsForUser(
    userId: string,
    reason: string,
    exceptLoginSessionId?: string
  ): Promise<void> {
    await this.repository.runInTransaction(async (tx) => {
      await this.repository.revokeAllLoginSessionsForUser(userId, reason, exceptLoginSessionId, tx);
      await this.repository.revokeAllRefreshTokensForUser(userId, reason, exceptLoginSessionId, tx);
    });

    log.info({ userId, reason, exceptLoginSessionId }, 'All login sessions revoked for user');
  }

  async listActiveSessions(userId: string) {
    return this.repository.listActiveLoginSessionsForUser(userId);
  }
}
