"use client";

import type { ReactNode } from "react";
import { AppSessionProvider } from "@/providers/session-provider";

/**
 * Single composition root for all client-side React providers. Add new
 * global providers (theme, query client, toast, etc.) here as they're
 * introduced — application code should only ever need to import
 * `AppProviders`, never assemble the provider tree itself.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return <AppSessionProvider>{children}</AppSessionProvider>;
}
