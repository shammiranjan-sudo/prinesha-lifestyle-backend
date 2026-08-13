/** Generic utility types shared across the codebase. */

export type Nullable<T> = T | null;
export type Optional<T> = T | undefined;
export type Maybe<T> = T | null | undefined;

/** Marks specific keys of T as required, leaving the rest untouched. */
export type RequireKeys<T, K extends keyof T> = T & Required<Pick<T, K>>;

/** Marks specific keys of T as optional, leaving the rest untouched. */
export type PartialKeys<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** A value that may be synchronous or asynchronous. */
export type MaybePromise<T> = T | Promise<T>;

/** Standard shape for offset-based paginated list inputs. */
export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

/** Standard shape for sortable list inputs. */
export interface SortParams<TField extends string = string> {
  sortBy?: TField;
  sortDirection?: "asc" | "desc";
}
