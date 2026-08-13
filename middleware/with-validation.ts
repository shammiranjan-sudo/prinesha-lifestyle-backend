import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { validateBody } from "@/validators/validate";

type ValidatedRouteHandler<TSchema extends z.ZodTypeAny, TContext = unknown> = (
  request: NextRequest,
  context: TContext,
  data: z.infer<TSchema>,
) => Promise<NextResponse> | NextResponse;

type RouteHandler<TContext = unknown> = (
  request: NextRequest,
  context: TContext,
) => Promise<NextResponse> | NextResponse;

/**
 * Validates the JSON request body against `schema` before invoking
 * `handler`, injecting the parsed, typed data as a third argument. Throws
 * `ValidationError` (=> 422) on malformed input.
 */
export function withValidation<TSchema extends z.ZodTypeAny, TContext = unknown>(
  schema: TSchema,
  handler: ValidatedRouteHandler<TSchema, TContext>,
): RouteHandler<TContext> {
  return async (request, context) => {
    const data = await validateBody(schema, request);
    return handler(request, context, data);
  };
}
