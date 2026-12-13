import * as Sentry from "@sentry/cloudflare";
import {
  buildRelease,
  resolveEnvironment,
  sanitizeHeaders,
  TAG_KEYS,
  type ErrorKind,
} from "@animeishi/observability";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import { AnnictApiError } from "@api/lib/annict/client";
import { annictErrorResponse } from "@api/lib/annict/errors";
import { AnnictSharedTokenRejectedError } from "@api/lib/annict/workCatalog";
import { DeletedUserError } from "@api/features/users/repository";
import {
  clearCronFailures,
  notifyApiFailures,
  notifyCronFailure,
  notifyFeedback as sendFeedbackAlert,
  notifyUserReport as sendUserReportAlert,
  type AlertBindings,
} from "@api/lib/discordAlert";

export type ObservabilityBindings = AlertBindings & {
  SENTRY_DSN?: string;
  ENVIRONMENT?: string;
  CF_VERSION_METADATA?: WorkerVersionMetadata;
};

export function buildSentryOptions(
  env: ObservabilityBindings,
): Sentry.CloudflareOptions {
  return {
    dsn: env.SENTRY_DSN,
    enabled: Boolean(env.SENTRY_DSN),
    environment: resolveEnvironment(env.ENVIRONMENT),
    release: buildRelease("api", env.CF_VERSION_METADATA?.id ?? "dev"),
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      httpHeaders: { request: { deny: ["x-annict-token"] } },
    },
    beforeSend: (event) => finalizeEvent(event),
  };
}

function finalizeEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  event.tags = {
    ...event.tags,
    [TAG_KEYS.app]: "animeishi-api",
    [TAG_KEYS.runtime]: "workers",
    [TAG_KEYS.errorKind]: classifyEvent(event),
  };
  if (event.request) {
    if (event.request.headers) {
      event.request = {
        ...event.request,
        headers: sanitizeHeaders(event.request.headers),
      };
    }
    delete event.request.data;
  }
  return event;
}

function classifyEvent(event: Sentry.ErrorEvent): ErrorKind {
  const value = event.exception?.values?.[0];
  return classifyByType(value?.type ?? "", value?.value ?? "");
}

function classifyError(err: unknown): ErrorKind {
  if (err instanceof AnnictApiError) return "annict";
  if (err instanceof Error) return classifyByType(err.name, err.message);
  return "unknown";
}

function classifyByType(type: string, message: string): ErrorKind {
  if (type === "AnnictApiError") return "annict";
  if (type === "ZodError") return "validation";
  const haystack = `${type} ${message}`;
  if (/\bD1_|sqlite/i.test(haystack)) return "db";
  if (/clerk|unauthorized/i.test(haystack)) return "auth";
  return "unknown";
}

export function captureApiError(err: unknown, c: Context): void {
  Sentry.withScope((scope) => {
    const requestId = c.get("requestId");
    if (requestId) {
      scope.setTag(TAG_KEYS.requestId, requestId);
    }
    scope.setContext("request", {
      route: routePath(c),
      method: c.req.method,
      path: c.req.path,
    });
    Sentry.captureException(err);
  });
}

function scheduleBackgroundTask(c: Context, task: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    // Hono の executionCtx getter はテスト環境（app.request）で throw する。
  }
}

export function notifyUserReport(
  c: Context,
  input: {
    reporterId: string;
    reportedUserId: string;
    reason: string;
    workListId?: number;
    tierListId?: number;
  },
): void {
  Sentry.withScope((scope) => {
    const requestId = c.get("requestId");
    if (requestId) {
      scope.setTag(TAG_KEYS.requestId, requestId);
    }
    scope.setFingerprint([
      "user_report",
      input.reportedUserId,
      input.workListId !== undefined
        ? `work_list:${input.workListId}`
        : input.tierListId !== undefined
          ? `tier_list:${input.tierListId}`
          : "user",
    ]);
    scope.setTag("report.reported_user_id", input.reportedUserId);
    if (input.workListId !== undefined) {
      scope.setTag("report.work_list_id", String(input.workListId));
    }
    if (input.tierListId !== undefined) {
      scope.setTag("report.tier_list_id", String(input.tierListId));
    }
    scope.setContext("user_report", input);
    Sentry.captureMessage("user_report_received", "warning");
  });
  scheduleBackgroundTask(c, sendUserReportAlert(c.env ?? {}));
}

export function notifyFeedback(c: Context): void {
  scheduleBackgroundTask(c, sendFeedbackAlert(c.env ?? {}));
}

export function reportApiFailure(
  err: unknown,
  c: Context,
  status: number,
): void {
  captureApiError(err, c);
  alertApiFailure(err, c, status);
}

function alertApiFailure(err: unknown, c: Context, status: number): void {
  scheduleBackgroundTask(
    c,
    notifyApiFailures(c.env ?? {}, [
      {
        kind: classifyError(err),
        status,
        route: routePath(c),
        method: c.req.method,
      },
    ]),
  );
}

export async function runCronJob(
  env: AlertBindings,
  job: string,
  task: () => Promise<unknown>,
): Promise<void> {
  try {
    await task();
    await clearCronFailures(env, job);
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: `${job}_cron_failed`,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    Sentry.withScope((scope) => {
      scope.setTag(TAG_KEYS.feature, "cron");
      scope.setContext("cron", { job });
      Sentry.captureException(err);
    });
    await notifyCronFailure(env, job);
  }
}

function isUserRecoverableAnnictAuthError(err: AnnictApiError): boolean {
  return err.status === 401 && !(err instanceof AnnictSharedTokenRejectedError);
}

export function handleError(err: Error, c: Context): Response {
  if (err instanceof HTTPException) {
    if (err.status >= 500) {
      captureApiError(err, c);
      alertApiFailure(err, c, err.status);
    }
    return err.getResponse();
  }
  if (err instanceof AnnictApiError) {
    const res = annictErrorResponse(c, err) ?? internalError(c);
    if (!isUserRecoverableAnnictAuthError(err)) {
      captureApiError(err, c);
      alertApiFailure(err, c, res.status);
    }
    return res;
  }
  if (err instanceof DeletedUserError) {
    return c.json({ error: "Unauthorized", code: "unauthorized" }, 401);
  }
  captureApiError(err, c);
  alertApiFailure(err, c, 500);
  return internalError(c);
}

function internalError(c: Context): Response {
  return c.json(
    {
      error: "Internal server error",
      code: "internal_error",
      requestId: c.get("requestId"),
    },
    500,
  );
}
