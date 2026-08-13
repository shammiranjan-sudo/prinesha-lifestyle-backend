export type { ApiSuccessBody, ApiErrorBody, ApiResponseBody } from "@/lib/http/api-response";
export type { PaginationMeta } from "@/lib/http/api-response";

/** Standard signature for a Next.js App Router route handler. */
export type RouteContext<TParams extends Record<string, string> = Record<string, string>> = {
  params: Promise<TParams>;
};
