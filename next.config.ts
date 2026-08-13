import type { NextConfig } from "next";

/**
 * Production-ready Next.js configuration.
 *
 * Kept intentionally minimal at the foundation stage — no business/domain
 * concerns here. Security headers and other cross-cutting HTTP concerns are
 * layered on in `middleware.ts`, not here, to keep a single source of truth.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,

  // Fail the production build on type errors. Foundation-level guarantee
  // that "green build" == "type-safe". Next.js 16 no longer runs ESLint as
  // part of `next build` (the `next lint` integration was removed) — lint
  // is enforced separately via `npm run lint` / CI, not the build config.
  typescript: {
    ignoreBuildErrors: false,
  },

  experimental: {
    // Keep server-only packages out of the client bundle.
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },

  serverExternalPackages: ["pino", "bcryptjs"],
};

export default nextConfig;
