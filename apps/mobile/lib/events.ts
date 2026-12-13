import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import {
  captureAnalyticsEvent,
  flushAnalytics,
  identifyAnalyticsUser,
  resetAnalyticsUser,
} from "@mobile/lib/analytics";
import {
  ANNICT_FUNNEL_EVENT,
  EventRateLimiter,
  TRACK_EVENT_ATTRS,
  userKeyDigestInput,
  userKeyFromDigest,
  type TrackedEventName,
} from "@animeishi/observability";

type TrackableEventName = TrackedEventName | typeof ANNICT_FUNNEL_EVENT;

export type TrackEventOptions = {
  userId?: string | null | undefined;
  /**
   * userId を渡さなかったとき、setEventContext のログイン中ユーザーで補うか（既定 true）。
   * false なら userId が無いイベントは user_key を付けずに送る。
   */
  fallbackToContextUser?: boolean;
  userKeyAttr?: string;
  autoAttributes?: boolean;
  rateLimitKey?: string;
  screen?: string;
};

const pendingSends = new Set<Promise<void>>();

const rateLimiter = new EventRateLimiter();

const eventContext = {
  userId: undefined as string | null | undefined,
  screen: undefined as string | undefined,
};

export function setEventContext(partial: {
  userId?: string | null | undefined;
  screen?: string | undefined;
}): void {
  if ("userId" in partial) {
    eventContext.userId = partial.userId;
    syncAnalyticsIdentity(partial.userId);
  }
  if ("screen" in partial) {
    eventContext.screen = partial.screen;
  }
}

export function trackEvent(
  name: TrackableEventName,
  attributes?: Record<string, string>,
  options?: TrackEventOptions,
): void {
  if (!rateLimiter.tryConsume(options?.rateLimitKey ?? name)) return;
  const promise = send(name, attributes, options);
  pendingSends.add(promise);
  void promise.finally(() => pendingSends.delete(promise));
}

export async function flushTrackedEvents(): Promise<void> {
  await Promise.all(pendingSends);
  await flushAnalytics();
}

// undefined は Clerk の読み込み中なので何もしない。
function syncAnalyticsIdentity(next: string | null | undefined): void {
  if (next) {
    void hashedUserKey(next).then((userKey) => {
      if (userKey && eventContext.userId === next) {
        return identifyAnalyticsUser(userKey);
      }
    });
  } else if (next === null) {
    void resetAnalyticsUser();
  }
}

async function send(
  name: TrackableEventName,
  attributes: Record<string, string> | undefined,
  options: TrackEventOptions | undefined,
): Promise<void> {
  try {
    const attrs: Record<string, string> = { ...attributes };
    if (options?.autoAttributes ?? true) {
      attrs[TRACK_EVENT_ATTRS.platform] = Platform.OS;
      attrs[TRACK_EVENT_ATTRS.appVersion] =
        Constants.expoConfig?.version ?? "dev";
      const screen = options?.screen ?? eventContext.screen;
      if (screen) {
        attrs[TRACK_EVENT_ATTRS.screen] = screen;
      }
    }
    const rawUserId =
      options?.userId ??
      (options?.fallbackToContextUser === false ? null : eventContext.userId);
    if (rawUserId) {
      const userKey = await hashedUserKey(rawUserId);
      if (userKey) {
        attrs[options?.userKeyAttr ?? TRACK_EVENT_ATTRS.userKey] = userKey;
      }
    }
    await captureAnalyticsEvent(name, attrs);
  } catch {}
}

const userKeyCache = new Map<string, Promise<string | undefined>>();

function hashedUserKey(userId: string): Promise<string | undefined> {
  const cached = userKeyCache.get(userId);
  if (cached) return cached;
  const promise = Promise.resolve()
    .then(() =>
      Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        userKeyDigestInput(userId),
      ),
    )
    .then(userKeyFromDigest)
    .catch(() => undefined);
  userKeyCache.set(userId, promise);
  void promise.then((value) => {
    if (value === undefined && userKeyCache.get(userId) === promise) {
      userKeyCache.delete(userId);
    }
  });
  return promise;
}

export function resetEventTrackingForTest(): void {
  rateLimiter.reset();
  pendingSends.clear();
  eventContext.userId = undefined;
  eventContext.screen = undefined;
  userKeyCache.clear();
}
