import type { PostHog } from "posthog-react-native";
import { resolveEnvironment } from "@animeishi/observability";
import { loadPostHogSdk } from "./posthogLoader";

const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

type FeatureFlagValue = boolean | string | undefined;

let clientPromise: Promise<PostHog | null> | null = null;

function posthogKey(): string {
  return process.env.EXPO_PUBLIC_POSTHOG_KEY?.trim() ?? "";
}

function posthogHost(): string {
  return process.env.EXPO_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST;
}

function isAnalyticsEnabled(): boolean {
  return posthogKey() !== "";
}

// reset() は登録済みの属性も消すため、reset のたびに付け直す。
function registerSuperProperties(client: PostHog): void {
  void client.register({
    environment: resolveEnvironment(process.env.EXPO_PUBLIC_ENVIRONMENT),
  });
}

function getClient(): Promise<PostHog | null> {
  if (!isAnalyticsEnabled()) return Promise.resolve(null);
  clientPromise ??= loadPostHogSdk()
    .then(async ({ PostHog: PostHogClient }) => {
      const client = new PostHogClient(posthogKey(), {
        host: posthogHost(),
        captureAppLifecycleEvents: false,
        enableSessionReplay: false,
        disableSurveys: true,
        errorTracking: { autocapture: false },
        disableGeoip: true,
      });
      // 端末に保存した識別子の復元前は getDistinctId() が空を返し、
      // resetAnalyticsUser の識別済み判定を誤るため、復元を待ってから使う。
      await client.ready();
      registerSuperProperties(client);
      return client;
    })
    .catch(() => {
      clientPromise = null;
      return null;
    });
  return clientPromise;
}

export async function captureAnalyticsEvent(
  name: string,
  properties: Record<string, string>,
): Promise<void> {
  try {
    (await getClient())?.capture(name, properties);
  } catch {}
}

export async function identifyAnalyticsUser(distinctId: string): Promise<void> {
  try {
    const client = await getClient();
    if (client && client.getDistinctId() !== distinctId) {
      client.identify(distinctId);
    }
  } catch {}
}

// identify 済みのときだけ reset する。SDK は識別子を端末に保存するため、
// アプリを閉じている間にサインアウト扱いになった場合も起動時にここで外す。
// 未識別で reset すると匿名 ID が毎回変わり、未ログインの再訪を追えなくなる。
export async function resetAnalyticsUser(): Promise<void> {
  try {
    const client = await getClient();
    if (client && client.getDistinctId() !== client.getAnonymousId()) {
      client.reset();
      registerSuperProperties(client);
    }
  } catch {}
}

export async function flushAnalytics(): Promise<void> {
  try {
    await (await getClient())?.flush();
  } catch {}
}

export function subscribeFeatureFlag(
  key: string,
  listener: (value: FeatureFlagValue) => void,
): () => void {
  let active = true;
  let unsubscribe: (() => void) | undefined;
  void getClient().then((client) => {
    if (!client || !active) return;
    try {
      listener(client.getFeatureFlag(key));
      unsubscribe = client.onFeatureFlags(() => {
        if (active) listener(client.getFeatureFlag(key));
      });
    } catch {}
  });
  return () => {
    active = false;
    unsubscribe?.();
  };
}

export function resetAnalyticsClientForTest(): void {
  clientPromise = null;
}
