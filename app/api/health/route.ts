import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { prisma } from "@/lib/db/prisma";
import { createLogger } from "@/lib/logger";

const log = createLogger("api:health");

/**
 * Liveness/readiness probe. Verifies the process is up and that the
 * database connection is reachable — the two things load balancers /
 * orchestrators need to know before routing traffic here.
 */
export const GET = withErrorHandling(async (_request: NextRequest) => {
  const startedAt = Date.now();
  let databaseOk = true;

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    databaseOk = false;
    log.error({ err: error }, "Database health check failed");
  }

  return ApiResponse.success({
    status: databaseOk ? "ok" : "degraded",
    database: databaseOk ? "connected" : "unreachable",
    latencyMs: Date.now() - startedAt,
    timestamp: new Date().toISOString(),
  });
});
