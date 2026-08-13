import type { Role } from "@/constants";
import type { DefaultSession } from "next-auth";

/**
 * Module augmentation for Auth.js — extends the default `Session`/`JWT`
 * shapes with the `id` and `role` fields the RBAC foundation depends on.
 * See lib/auth/auth.ts for where these are populated.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
    } & DefaultSession["user"];
  }

  interface User {
    role?: Role;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: Role;
  }
}
