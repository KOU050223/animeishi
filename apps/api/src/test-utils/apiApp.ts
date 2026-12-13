import type { Env, Hono } from "hono";
import { handleError } from "@api/observability";

export function applyApiErrorHandling<E extends Env>(app: Hono<E>): Hono<E> {
  app.onError(handleError);
  return app;
}
