import type { Context } from "hono";
import { AnnictApiError } from "@api/lib/annict/client";
import { AnnictSharedTokenRejectedError } from "@api/lib/annict/workCatalog";

export function annictErrorResponse(c: Context, err: unknown) {
  if (err instanceof AnnictSharedTokenRejectedError) {
    return c.json(
      {
        error: "The shared Annict token was rejected",
        code: "annict_shared_token_unavailable",
      },
      503,
    );
  }
  if (err instanceof AnnictApiError) {
    if (err.status === 401) {
      return c.json(
        { error: "Annict token is invalid", code: "annict_token_invalid" },
        401,
      );
    }
    if (err.status === 429) {
      c.header("Retry-After", String(err.retryAfterSeconds ?? 60));
      return c.json(
        { error: "Annict rate limit exceeded", code: "annict_rate_limited" },
        429,
      );
    }
    return c.json(
      { error: "Annict upstream request failed", code: "annict_upstream" },
      502,
    );
  }
  return null;
}
