import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { ApiResponse, type ApiErrorBody } from "@/lib/http/api-response";
import { createLogger } from "@/lib/logger";
import { HTTP_STATUS, ERROR_CODES } from "@/constants";
import { appConfig } from "@/config/app.config";
import type { NextResponse } from "next/server";

const log = createLogger("http:error-handler");

/**
 * Global error handler for API route handlers.
 *
 * Route handlers should not contain their own try/catch-to-response
 * boilerplate; instead they throw `AppError` subclasses (or let unexpected
 * errors propagate) and wrap their body with `withErrorHandling` from
 * `middleware/with-error-handling.ts`, which delegates here.
 *
 * Rules enforced:
 *  - Known operational errors (`AppError`) surface their real message/code.
 *  - Zod validation errors are normalized into a 422 VALIDATION_ERROR.
 *  - Anything else is logged with full detail server-side but only ever
 *    exposes a generic message to the client — never leak stack traces,
 *    SQL, or internal detail in production.
 */
export function handleApiError(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof AppError) {
    if (!error.isOperational) {
      log.error({ err: error }, "Non-operational AppError");
    }
    return ApiResponse.error({
      status: error.statusCode,
      code: error.code,
      message: error.message,
      details: error.details,
    });
  }

  if (error instanceof ZodError) {
    return ApiResponse.error({
      status: HTTP_STATUS.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: "Validation failed",
      details: error.flatten(),
    });
  }

  // Unknown/unexpected error — log full detail, expose nothing.
  log.error({ err: error }, "Unhandled error");

  return ApiResponse.error({
    status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
    code: ERROR_CODES.INTERNAL_ERROR,
    message: appConfig.app.isProduction
      ? "An unexpected error occurred"
      : error instanceof Error
        ? error.message
        : "An unexpected error occurred",
  });
}
