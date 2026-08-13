import type { NextResponse, NextRequest } from "next/server";
import { handleApiError } from "@/lib/http/error-handler";

type RouteHandler<TContext = unknown> = (
  request: NextRequest,
  context: TContext,
) => Promise<NextResponse> | NextResponse;

/**
 * Wraps an API route handler so any thrown error (AppError, ZodError, or
 * unexpected) is funneled through the global error handler and turned into
 * a consistent `ApiResponse.error(...)` — route handlers stay free of
 * try/catch boilerplate.
 *
 * Usage:
 *   export const GET = withErrorHandling(async (request) => { ... });
 */
export function withErrorHandling<TContext = unknown>(
  handler: RouteHandler<TContext>,
): RouteHandler<TContext> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      return handleApiError(error);
    }
  };
}
