import type * as Sentry from "@sentry/react-native";
import { Platform } from "react-native";
import {
  buildRelease,
  resolveEnvironment,
  sanitizeHeaders,
  TAG_KEYS,
  type ErrorKind,
} from "@animeishi/observability";
import { ApiRequestError } from "@mobile/lib/apiError";
import { resolveRuntime } from "@mobile/lib/observabilityRuntime";

export type ObservabilityEnv = {
  sentryDsn?: string | undefined;
  environment?: string | undefined;
  appVersion?: string | undefined;
};

type BeforeSend = NonNullable<Sentry.ReactNativeOptions["beforeSend"]>;
type MobileEvent = Parameters<BeforeSend>[0];
type MobileHint = Parameters<BeforeSend>[1];

export function isSentryEnabled(dsn: string | undefined): boolean {
  return Boolean(dsn?.startsWith("https://") && dsn.includes("@"));
}

export function buildSentryOptions(
  env: ObservabilityEnv,
): Sentry.ReactNativeOptions {
  return {
    dsn: env.sentryDsn,
    enabled: isSentryEnabled(env.sentryDsn),
    environment: resolveEnvironment(env.environment),
    release: buildRelease("mobile", env.appVersion ?? "dev"),
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: (event, hint) => finalizeEvent(event, hint),
  };
}

function finalizeEvent(
  event: MobileEvent,
  hint: MobileHint,
): MobileEvent | null {
  if (shouldDropEvent(event, hint)) return null;
  event.tags = {
    ...event.tags,
    [TAG_KEYS.app]: "animeishi-mobile",
    [TAG_KEYS.runtime]: resolveRuntime(),
    [TAG_KEYS.platform]: Platform.OS,
    [TAG_KEYS.errorKind]: classifyEvent(event, hint),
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

function shouldDropEvent(event: MobileEvent, hint: MobileHint): boolean {
  const status = apiErrorStatus(hint.originalException);
  if (status !== null) return status < 500;
  const value = event.exception?.values?.[0];
  return isConnectivityError(value?.type ?? "", value?.value ?? "");
}

function classifyEvent(event: MobileEvent, hint: MobileHint): ErrorKind {
  const status = apiErrorStatus(hint.originalException);
  if (status !== null) {
    if (status === 401 || status === 403) return "auth";
    if (status >= 500) return "upstream";
    return "validation";
  }
  const value = event.exception?.values?.[0];
  const type = value?.type ?? "";
  const message = value?.value ?? "";
  if (type === "ZodError") return "validation";
  if (isConnectivityError(type, message)) return "upstream";
  if (/clerk|unauthorized/i.test(`${type} ${message}`)) return "auth";
  return "unknown";
}

// ApiRequestError の HTTP ステータスを取り出す。ホットリロード等で
// プロトタイプが剥がれる経路に備え、instanceof に加えて name/status でも判定する。
function apiErrorStatus(err: unknown): number | null {
  if (err instanceof ApiRequestError) return err.status;
  const e = err as { name?: unknown; status?: unknown } | null;
  if (e?.name === "ApiRequestError" && typeof e.status === "number") {
    return e.status;
  }
  return null;
}

// 端末側の通信断。Hermes は "Network request failed"、Web は
// "Failed to fetch" / "Load failed" / "NetworkError" が出る。
function isConnectivityError(type: string, message: string): boolean {
  if (type === "AbortError") return true;
  return /network request failed|failed to fetch|load failed|networkerror|timed? ?out|econn|aborted/i.test(
    `${type} ${message}`,
  );
}
