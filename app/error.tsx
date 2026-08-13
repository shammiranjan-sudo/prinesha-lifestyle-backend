"use client";

import { useEffect } from "react";

/**
 * Route-segment error boundary. Catches rendering errors thrown by
 * pages/layouts within this segment. Server-side API errors are handled
 * separately by `lib/http/error-handler.ts` — this only covers React
 * rendering failures.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-24 text-center">
      <h2 className="text-xl font-semibold">Something went wrong</h2>
      <button
        type="button"
        onClick={reset}
        className="rounded-md border px-4 py-2 text-sm"
      >
        Try again
      </button>
    </div>
  );
}
