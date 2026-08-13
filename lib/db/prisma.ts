import { PrismaClient } from "@prisma/client";
import { appConfig } from "@/config/app.config";

/**
 * Prisma client singleton.
 *
 * In development, Next.js hot-reloads modules, which would otherwise create
 * a new `PrismaClient` (and a new connection pool) on every edit. We cache
 * the instance on `globalThis` to guarantee exactly one client per process,
 * as recommended by Prisma for Next.js.
 */
declare global {
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__prisma ??
  new PrismaClient({
    log: appConfig.app.isDevelopment ? ["warn", "error"] : ["error"],
  });

if (!appConfig.app.isProduction) {
  globalThis.__prisma = prisma;
}
