import type { z } from "zod";
import { ValidationError } from "@/lib/errors";

/**
 * Parses `input` against `schema`, throwing a normalized `ValidationError`
 * (rather than a raw `ZodError`) on failure. Route handlers and services
 * should validate untrusted input (request bodies, query params, route
 * params) through this single entry point.
 */
export function validate<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  input: unknown,
): z.infer<TSchema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError("Validation failed", result.error.flatten());
  }
  return result.data;
}

/** Parses a `Request`/`NextRequest` JSON body against `schema`. */
export async function validateBody<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  request: Request,
): Promise<z.infer<TSchema>> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
  return validate(schema, json);
}

/** Parses a `URLSearchParams`-derived object against `schema`. */
export function validateQuery<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  searchParams: URLSearchParams,
): z.infer<TSchema> {
  return validate(schema, Object.fromEntries(searchParams.entries()));
}
