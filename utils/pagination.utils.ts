import { appConfig } from "@/config/app.config";

/** Clamps and normalizes raw page/pageSize query input into safe values. */
export function normalizePagination(input: {
  page?: number | string;
  pageSize?: number | string;
}): { page: number; pageSize: number } {
  const page = Math.max(1, toInt(input.page, 1));
  const pageSize = Math.min(
    appConfig.api.maxPageSize,
    Math.max(1, toInt(input.pageSize, appConfig.api.defaultPageSize)),
  );
  return { page, pageSize };
}

function toInt(value: number | string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const n = typeof value === "number" ? value : parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}
