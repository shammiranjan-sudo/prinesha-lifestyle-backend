import type { Role } from '@/constants';
import type { DefaultSession } from 'next-auth';

/**
 * Module augmentation for Auth.js — extends the default `Session`/`JWT`
 * shapes with the `id` and `role` fields the RBAC foundation depends on.
 * See lib/auth/auth.ts for where these are populated.
 */
declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      role: Role;
      /** Opaque `LoginSession` reference — not a secret itself, but the key
       * that lets `lib/auth/rbac.ts` check server-side revocation on every
       * request. See `services/session.service.ts`. */
      loginSessionToken?: string;
    } & DefaultSession['user'];
  }

  interface User {
    role?: Role;
    loginSessionToken?: string;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string;
    role?: Role;
    loginSessionToken?: string;
  }
}
