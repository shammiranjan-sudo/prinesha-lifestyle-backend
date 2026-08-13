import { NextResponse } from "next/server";
import { HTTP_STATUS, type ErrorCode } from "@/constants";

/**
 * Standard, consistent API response envelope.
 *
 * Every route handler in the application should return responses built
 * through `ApiResponse`, never a raw `NextResponse.json(...)`. This keeps
 * the contract identical across every endpoint the frontend/mobile/partner
 * clients consume.
 */
export interface ApiSuccessBody<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: ErrorCode | "INTERNAL_ERROR";
    message: string;
    details?: unknown;
  };
}

export type ApiResponseBody<T> = ApiSuccessBody<T> | ApiErrorBody;

export const ApiResponse = {
  success<T>(
    data: T,
    init?: { status?: number; meta?: Record<string, unknown> },
  ): NextResponse<ApiSuccessBody<T>> {
    return NextResponse.json(
      { success: true, data, ...(init?.meta ? { meta: init.meta } : {}) },
      { status: init?.status ?? HTTP_STATUS.OK },
    );
  },

  created<T>(data: T, meta?: Record<string, unknown>): NextResponse<ApiSuccessBody<T>> {
    return ApiResponse.success(data, { status: HTTP_STATUS.CREATED, meta });
  },

  noContent(): NextResponse {
    return new NextResponse(null, { status: HTTP_STATUS.NO_CONTENT });
  },

  error(params: {
    status: number;
    code: ErrorCode | "INTERNAL_ERROR";
    message: string;
    details?: unknown;
  }): NextResponse<ApiErrorBody> {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: params.code,
          message: params.message,
          ...(params.details !== undefined ? { details: params.details } : {}),
        },
      },
      { status: params.status },
    );
  },
};

/**
 * Pagination envelope, layered on top of `ApiResponse.success` meta for
 * list endpoints.
 */
export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function buildPaginationMeta(params: {
  page: number;
  pageSize: number;
  total: number;
}): PaginationMeta {
  return {
    page: params.page,
    pageSize: params.pageSize,
    total: params.total,
    totalPages: Math.max(1, Math.ceil(params.total / params.pageSize)),
  };
}
