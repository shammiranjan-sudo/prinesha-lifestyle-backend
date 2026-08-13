import { appConfig } from "@/config/app.config";

/**
 * Placeholder landing page. No business/UI features belong here yet — this
 * exists only so the App Router has a valid root route and the build
 * pipeline can be verified end-to-end.
 */
export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-24 text-center">
      <h1 className="text-2xl font-semibold">{appConfig.app.name}</h1>
      <p className="text-sm text-neutral-500">Backend foundation — PL-01</p>
    </main>
  );
}
