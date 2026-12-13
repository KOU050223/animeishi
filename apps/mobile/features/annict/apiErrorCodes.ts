import { ApiRequestError } from "@mobile/lib/apiError";

const ANNICT_TOKEN_ERROR_CODES: ReadonlySet<string> = new Set([
  "annict_token_required",
  "annict_token_invalid",
  "annict_shared_token_unavailable",
]);

export function isAnnictTokenError(error: unknown): boolean {
  return (
    error instanceof ApiRequestError &&
    error.code !== undefined &&
    ANNICT_TOKEN_ERROR_CODES.has(error.code)
  );
}

export function isAnnictRateLimitedError(error: unknown): boolean {
  return (
    error instanceof ApiRequestError && error.code === "annict_rate_limited"
  );
}
