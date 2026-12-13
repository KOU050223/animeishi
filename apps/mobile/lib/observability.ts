import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";
import type { ComponentType } from "react";
import { buildSentryOptions } from "@mobile/lib/observabilityShared";

export {
  buildSentryOptions,
  isSentryEnabled,
} from "@mobile/lib/observabilityShared";

let initialized = false;

export function initObservability(): void {
  if (initialized) return;
  initialized = true;
  Sentry.init(
    buildSentryOptions({
      sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
      environment: process.env.EXPO_PUBLIC_ENVIRONMENT,
      appVersion: Constants.expoConfig?.version ?? undefined,
    }),
  );
}

export function wrapWithSentry<P extends Record<string, unknown>>(
  Component: ComponentType<P>,
): ComponentType<P> {
  return Sentry.wrap(Component);
}

export function captureException(error: unknown): void {
  Sentry.captureException(error);
}

export function flushSentry(): Promise<boolean> {
  return Sentry.flush();
}
