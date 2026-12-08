export type SentryModule = typeof import("@sentry/react-native");

export function loadSentrySdk(): Promise<SentryModule> {
  return import("@sentry/react-native");
}
