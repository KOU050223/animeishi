import type { ComponentType } from "react";
import Constants from "expo-constants";
import { loadSentrySdk, type SentryModule } from "@mobile/lib/sentryLoader";
import {
  buildSentryOptions,
  isSentryEnabled,
} from "@mobile/lib/observabilityShared";

export {
  buildSentryOptions,
  isSentryEnabled,
} from "@mobile/lib/observabilityShared";
export type { ObservabilityEnv } from "@mobile/lib/observabilityShared";

type QueuedEvent = {
  error: unknown;
  mechanism?: { type: string; handled: boolean };
};

const BUFFER_LIMIT = 50;
const pendingEvents: QueuedEvent[] = [];

let initialized = false;
let sentry: SentryModule | null = null;
let loadPromise: Promise<SentryModule | null> | null = null;
let initialLoadRequested = false;

function sentryEnabled(): boolean {
  return isSentryEnabled(process.env.EXPO_PUBLIC_SENTRY_DSN);
}

function enqueue(event: QueuedEvent): void {
  if (pendingEvents.length >= BUFFER_LIMIT) pendingEvents.shift();
  pendingEvents.push(event);
  if (initialLoadRequested && !loadPromise && !sentry && sentryEnabled()) {
    void loadSentry();
  }
}

function onGlobalError(event: ErrorEvent): void {
  if (sentry) return;
  enqueue({
    error: event.error ?? event.message,
    mechanism: { type: "onerror", handled: false },
  });
}

function onUnhandledRejection(event: PromiseRejectionEvent): void {
  if (sentry) return;
  enqueue({
    error: event.reason,
    mechanism: { type: "onunhandledrejection", handled: false },
  });
}

// requestIdleCallback が無い環境（古い Safari・テスト用 jsdom 等）は
// setTimeout にフォールバックする。
function scheduleAfterFirstPaint(callback: () => void): void {
  const requestIdleCallback = (
    globalThis as {
      requestIdleCallback?: (
        cb: () => void,
        options?: { timeout: number },
      ) => number;
    }
  ).requestIdleCallback;
  if (requestIdleCallback) {
    requestIdleCallback(callback, { timeout: 3000 });
  } else {
    setTimeout(callback, 0);
  }
}

function loadSentry(): Promise<SentryModule | null> {
  loadPromise ??= loadSentrySdk()
    .then((module) => {
      module.init(
        buildSentryOptions({
          sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
          environment: process.env.EXPO_PUBLIC_ENVIRONMENT,
          appVersion: Constants.expoConfig?.version ?? undefined,
        }),
      );
      sentry = module;
      for (const event of pendingEvents.splice(0)) {
        if (event.mechanism) {
          module.captureException(event.error, {
            mechanism: event.mechanism,
          });
        } else {
          module.captureException(event.error);
        }
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("error", onGlobalError);
        window.removeEventListener("unhandledrejection", onUnhandledRejection);
      }
      return module;
    })
    .catch(() => {
      loadPromise = null;
      return null;
    });
  return loadPromise;
}

export function initObservability(): void {
  if (initialized) return;
  initialized = true;
  if (!sentryEnabled()) return;
  if (typeof window !== "undefined") {
    window.addEventListener("error", onGlobalError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
  }
  scheduleAfterFirstPaint(() => {
    initialLoadRequested = true;
    void loadSentry();
  });
}

// ルートコンポーネントを包む関数。ネイティブの Sentry.wrap が被せる
// Profiler / TouchEventBoundary / FeedbackFormProvider は tracing・
// feedback を使わない設定では実質 no-op で、エラー捕捉はグローバル
// ハンドラが担うため、Web では何も被せずそのまま返す。
export function wrapWithSentry<P extends Record<string, unknown>>(
  Component: ComponentType<P>,
): ComponentType<P> {
  return Component;
}

export function captureException(error: unknown): void {
  if (sentry) {
    sentry.captureException(error);
    return;
  }
  if (!sentryEnabled()) return;
  enqueue({ error });
}

export async function flushSentry(): Promise<boolean> {
  if (!sentry && sentryEnabled()) {
    initialLoadRequested = true;
    await loadSentry();
  }
  return sentry ? sentry.flush() : false;
}

export function resetObservabilityForTest(): void {
  initialized = false;
  sentry = null;
  loadPromise = null;
  initialLoadRequested = false;
  pendingEvents.length = 0;
  if (typeof window !== "undefined") {
    window.removeEventListener("error", onGlobalError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
  }
}
