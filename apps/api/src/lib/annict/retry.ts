import { AnnictApiError, AnnictBudgetExhaustedError } from "./client";

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 300;

function isRetriable(err: unknown): err is AnnictApiError {
  return (
    err instanceof AnnictApiError &&
    !(err instanceof AnnictBudgetExhaustedError) &&
    (err.status === 0 || err.status === 429 || err.status >= 500)
  );
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type AnnictRetryOptions = {
  maxAttempts?: number;
  onRetry?: (err: AnnictApiError, attempt: number) => void;
  sleep?: (ms: number) => Promise<void>;
};

export async function withAnnictRetry<T>(
  fn: () => Promise<T>,
  options: AnnictRetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const sleep = options.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (!isRetriable(err)) throw err;
      attempt++;
      if (attempt >= maxAttempts) throw err;
      options.onRetry?.(err, attempt);
      await sleep(DEFAULT_BASE_DELAY_MS * attempt);
    }
  }
}
