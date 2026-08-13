/**
 * Composes unary functions right-to-left, e.g.:
 *   compose(withErrorHandling, withAuth(handler))
 * is equivalent to withErrorHandling(withAuth(handler)).
 * Provided for readability when stacking 3+ middleware wrappers.
 */
export function compose<T>(...fns: Array<(arg: T) => T>): (arg: T) => T {
  return (arg: T) => fns.reduceRight((acc, fn) => fn(acc), arg);
}
