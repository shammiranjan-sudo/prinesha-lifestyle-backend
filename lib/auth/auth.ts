import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { appConfig } from "@/config/app.config";
import { ROLES, type Role } from "@/constants";
import { credentialsSchema, verifyCredentials } from "@/lib/auth/verify-credentials";
import { prisma } from "@/lib/db/prisma";

/**
 * Auth.js (NextAuth v5) foundation.
 *
 * This wires up session strategy, callbacks, and the RBAC `role` claim
 * end-to-end so business modules can add real providers/authorization
 * without touching this plumbing. No sign-in UI or business authorization
 * rules live here — only the infrastructure.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: appConfig.auth.secret,
  trustHost: appConfig.auth.trustHost,
  debug: !appConfig.app.isProduction,
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt",
    maxAge: appConfig.auth.sessionMaxAgeSeconds,
    updateAge: appConfig.auth.sessionUpdateAgeSeconds,
  },
  cookies: {
    sessionToken: {
      name: `${appConfig.auth.useSecureCookies ? "__Secure-" : ""}authjs.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: appConfig.auth.useSecureCookies,
      },
    },
    callbackUrl: {
      name: `${appConfig.auth.useSecureCookies ? "__Secure-" : ""}authjs.callback-url`,
      options: {
        sameSite: "lax",
        path: "/",
        secure: appConfig.auth.useSecureCookies,
      },
    },
    csrfToken: {
      name: `${appConfig.auth.useSecureCookies ? "__Host-" : ""}authjs.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: appConfig.auth.useSecureCookies,
      },
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const identity = await verifyCredentials(parsed.data);
        if (!identity) return null;

        return {
          id: identity.id,
          email: identity.email,
          role: identity.role as Role,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user.role as Role) ?? ROLES.CUSTOMER;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.id) session.user.id = token.id as string;
      session.user.role = (token.role as Role) ?? ROLES.CUSTOMER;
      return session;
    },
  },
});
