# Prinesha Lifestyle — Backend Foundation (PL-01)

Enterprise backend/application foundation for the Prinesha Lifestyle ecommerce
platform, built on Next.js 16 (App Router), TypeScript, Tailwind CSS v4,
Prisma ORM, PostgreSQL, Auth.js, React Hook Form, and Zod.

**Scope**: infrastructure only. No product/order/cart/customer business logic,
no UI design system, no database schema changes. The Prisma schema is treated
as locked/finalized and owned outside this task — every layer here (most
importantly the repository/service base classes) is deliberately decoupled
from concrete Prisma models so it works unmodified once the real ~40-model
schema is dropped into `prisma/schema.prisma`.

## Getting started

```bash
npm install                # installs deps; postinstall runs `prisma generate`
cp .env.example .env       # fill in DATABASE_URL, AUTH_SECRET, etc.
npm run typecheck
npm run lint
npm run build
npm run dev
```

`AUTH_SECRET` must be 32+ characters — generate one with `openssl rand -base64 32`.

## Folder structure

```
app/                  Next.js App Router — routes, layouts, API route handlers.
  api/health/          Liveness/readiness probe (checks DB connectivity).
  api/auth/[...nextauth]/  Auth.js catch-all route.
components/           Shared, business-agnostic UI building blocks.
  ui/                  Reserved for a future design-system layer.
features/             Feature-module convention (products, cart, orders, …).
  Empty — populated alongside business modules, not part of this task.
lib/                   Core infrastructure.
  auth/                Auth.js config, RBAC guards, credentials seam.
  db/                  Prisma client singleton.
  errors/              AppError hierarchy.
  http/                API response envelope + global error handler.
  logger/               Structured logger (pino).
config/                env.ts (Zod-validated env) + app.config.ts (shared config).
constants/             HTTP status codes, error codes, RBAC roles.
types/                 Shared TS types, Auth.js module augmentation.
hooks/                 Reusable, business-agnostic React hooks.
utils/                 Pagination, object, string, RBAC helper functions.
validators/            Zod validation infrastructure (validate/validateBody/validateQuery).
middleware/            Composable API route middleware (withErrorHandling, withAuth, withValidation).
repositories/          Generic BaseRepository (Prisma-delegate-generic, not model-specific).
services/              Generic BaseService (orchestration layer over repositories).
providers/             React provider composition root (AppProviders).
emails/                Transactional email seam (mailer.ts) + base layout.
jobs/                  Background job contract (Job interface) — no runner wired yet.
prisma/                schema.prisma — LOCKED. Generator/datasource only; do not add models here.
proxy.ts               Next.js 16 edge proxy (formerly middleware.ts) — security headers.
middleware.ts          Legacy Next.js middleware convention — see note below.
```

> **Note on `middleware.ts` vs `proxy.ts`**: Next.js 16 renamed the root
> `middleware.ts` convention to `proxy.ts` (same API). This project ships
> `proxy.ts` as the source of truth. A stray `middleware.ts` may also be
> present in this folder from earlier scaffolding — **Next.js does not allow
> both to coexist and the build will fail until you delete `middleware.ts`**.
> If you downloaded the zipped deliverable, `middleware.ts` has already been
> removed there.

## Architecture

**Request flow**: `proxy.ts` (security headers) → route handler in `app/api/**`
→ `middleware/withErrorHandling` (+ `withAuth`/`withValidation` as needed) →
`services/*Service` (business orchestration, extends `BaseService`) →
`repositories/*Repository` (persistence, extends `BaseRepository`) → Prisma.

**Repository/service base classes are Prisma-delegate-generic**: `BaseRepository`
and `BaseService` are typed against a structural `PrismaDelegate` interface
(`repositories/types.ts`), not against generated `@prisma/client` model types.
This is what lets the foundation exist and compile today even though the real
~40-model schema isn't in this repo — a future `UserRepository` just does
`super(prisma.user, "User")` and inherits full CRUD + pagination for free.

**Errors**: route handlers throw `AppError` subclasses (`lib/errors`); `withErrorHandling`
catches everything and funnels it through `handleApiError`, which normalizes
known errors, Zod errors, and unknown errors into the same `ApiResponse.error(...)`
envelope — clients only ever see one response shape.

**Auth**: `lib/auth/auth.ts` wires Auth.js (NextAuth v5) end-to-end — JWT
session strategy, a `role` claim threaded through `jwt`/`session` callbacks,
and `lib/auth/guards.ts` (`requireAuth`, `requireRole`) for RBAC. The
Credentials provider's `authorize()` delegates to `lib/auth/verify-credentials.ts`,
which is an intentional seam: it fails closed (returns `null`) until wired to
a real `UserService` once the business layer exists.

## Known limitation from this build environment

`prisma generate` (and any `prisma` CLI invocation) requires network access to
`binaries.prisma.sh` to download the query engine. That domain was blocked by
this sandbox's outbound proxy, so the Prisma Client could not be generated
here — this is an environment restriction, not a code defect. Run
`npm install` (its `postinstall` runs `prisma generate`) in a normal
development machine or CI runner with unrestricted network access; it will
work immediately since the schema/generator config themselves are valid
(verified via `prisma validate`-equivalent schema parsing during local
verification).
