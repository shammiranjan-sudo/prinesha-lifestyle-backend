"use client";

import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";

/**
 * Client-side Auth.js session context. Wraps the app so `useSession()` is
 * available in any client component without every feature re-importing
 * `next-auth/react` directly.
 */
export function AppSessionProvider({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
