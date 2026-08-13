import { NextResponse, type NextRequest } from "next/server";

/**
 * Next.js Proxy (formerly "Middleware") — runs on every request before it
 * reaches a route handler or page. Renamed from `middleware.ts` to
 * `proxy.ts` per the Next.js 16 convention; behavior/API is unchanged.
 *
 * Foundation-level responsibilities only: baseline security headers.
 * Route-level auth/RBAC enforcement lives in `middleware/with-auth.ts`
 * (that directory holds composable API route middleware, a different
 * concept from this file), applied per-handler once protected business
 * routes exist, since which routes require which role is a business
 * concern, not infrastructure.
 */
export function proxy(_request: NextRequest) {
  const response = NextResponse.next();

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload",
  );

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static, _next/image (build assets)
     * - favicon.ico, and other static files
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)",
  ],
};
