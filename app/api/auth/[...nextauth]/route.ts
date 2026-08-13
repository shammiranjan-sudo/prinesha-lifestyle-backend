import { handlers } from "@/lib/auth/auth";

/**
 * Auth.js catch-all route. All GET/POST auth traffic (session, callback,
 * csrf, providers, etc.) is delegated to the handlers Auth.js generates
 * from the config in `lib/auth/auth.ts`.
 */
export const { GET, POST } = handlers;
