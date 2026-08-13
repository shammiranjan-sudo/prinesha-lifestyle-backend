import { prisma } from '@/lib/db/prisma';
import type { Prisma } from '@prisma/client';

type DbClient = Prisma.TransactionClient | typeof prisma;

function getClient(client?: DbClient) {
  return client ?? prisma;
}

export class SessionRepository {
  async runInTransaction<T>(callback: (client: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(callback);
  }

  async createLoginSession(
    data: {
      userId: string;
      sessionTokenHash: string;
      expiresAt: Date;
      ipAddress?: string | null;
      userAgent?: string | null;
    },
    client?: DbClient
  ) {
    const db = getClient(client);
    return db.loginSession.create({ data });
  }

  async findLoginSessionByTokenHash(sessionTokenHash: string, client?: DbClient) {
    const db = getClient(client);
    return db.loginSession.findUnique({ where: { sessionTokenHash } });
  }

  async findLoginSessionById(id: string, client?: DbClient) {
    const db = getClient(client);
    return db.loginSession.findUnique({ where: { id } });
  }

  async listActiveLoginSessionsForUser(userId: string, client?: DbClient) {
    const db = getClient(client);
    return db.loginSession.findMany({
      where: { userId, revokedAt: null },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  async touchLoginSession(id: string, lastSeenAt: Date, client?: DbClient) {
    const db = getClient(client);
    return db.loginSession.update({ where: { id }, data: { lastSeenAt } });
  }

  /** `updateMany` + `revokedAt: null` in the WHERE makes this idempotent:
   * revoking an already-revoked session is a harmless no-op (`count: 0`),
   * never overwrites an earlier `revokedReason`. */
  async revokeLoginSession(id: string, reason: string, client?: DbClient) {
    const db = getClient(client);
    return db.loginSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async revokeAllLoginSessionsForUser(
    userId: string,
    reason: string,
    exceptId: string | undefined,
    client?: DbClient
  ) {
    const db = getClient(client);
    return db.loginSession.updateMany({
      where: { userId, revokedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async createRefreshToken(
    data: {
      userId: string;
      loginSessionId: string;
      tokenHash: string;
      family: string;
      expiresAt: Date;
    },
    client?: DbClient
  ) {
    const db = getClient(client);
    return db.refreshToken.create({ data });
  }

  async findRefreshTokenByHash(tokenHash: string, client?: DbClient) {
    const db = getClient(client);
    return db.refreshToken.findUnique({ where: { tokenHash } });
  }

  async revokeRefreshToken(
    id: string,
    data: { reason: string; replacedBy?: string },
    client?: DbClient
  ) {
    const db = getClient(client);
    return db.refreshToken.update({
      where: { id },
      data: { revokedAt: new Date(), revokedReason: data.reason, replacedBy: data.replacedBy },
    });
  }

  /** Used on reuse detection: revoking an entire rotation chain at once. */
  async revokeRefreshTokenFamily(family: string, reason: string, client?: DbClient) {
    const db = getClient(client);
    return db.refreshToken.updateMany({
      where: { family, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async revokeRefreshTokensForSession(loginSessionId: string, reason: string, client?: DbClient) {
    const db = getClient(client);
    return db.refreshToken.updateMany({
      where: { loginSessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async revokeAllRefreshTokensForUser(
    userId: string,
    reason: string,
    exceptLoginSessionId: string | undefined,
    client?: DbClient
  ) {
    const db = getClient(client);
    return db.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptLoginSessionId ? { loginSessionId: { not: exceptLoginSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}
