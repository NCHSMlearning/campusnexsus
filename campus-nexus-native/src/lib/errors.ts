export function isNetworkError(error: unknown): boolean {
  const text = `${(error as Error)?.name ?? ''} ${(error as Error)?.message ?? ''}`;
  return /network request failed|failed to fetch|fetch failed|AuthRetryableFetchError|FunctionsFetchError|timed? ?out|abort/i.test(text);
}

export function describeError(error: unknown, fallback: string): string {
  if (isNetworkError(error)) return 'You appear to be offline. Check your connection and try again.';
  return fallback;
}

/** Errors whose message was written for the person using the app. */
export class UserError extends Error {}
