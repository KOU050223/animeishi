export type PostHogModule = typeof import("posthog-react-native");

export function loadPostHogSdk(): Promise<PostHogModule> {
  return import("posthog-react-native");
}
