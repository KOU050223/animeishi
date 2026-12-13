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

/** Clerk の userId（undefined = 読み込み中、null = 未ログイン）を状態として持つ */
type EventIdentity =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; userId: string };

function identityFromClerkUserId(
  userId: string | null | undefined,
): EventIdentity {
  if (userId === undefined) return { status: "loading" };
  if (userId === null) return { status: "signedOut" };
  return { status: "signedIn", userId };
}

const eventContext = {
  identity: { status: "loading" } as EventIdentity,
  screen: undefined as string | undefined,
};

function contextUserId(): string | null {
  return eventContext.identity.status === "signedIn"
    ? eventContext.identity.userId
    : null;
}

export function setEventContext(partial: {
  userId?: string | null | undefined;
  screen?: string | undefined;
}): void {
  if ("userId" in partial) {
    eventContext.identity = identityFromClerkUserId(partial.userId);
    syncAnalyticsIdentity(eventContext.identity);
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

function syncAnalyticsIdentity(identity: EventIdentity): void {
  switch (identity.status) {
    case "loading":
      return;
    case "signedOut":
      void resetAnalyticsUser();
      return;
    case "signedIn": {
      const { userId } = identity;
      void hashedUserKey(userId).then((userKey) => {
        if (userKey && contextUserId() === userId) {
          return identifyAnalyticsUser(userKey);
        }
      });
    }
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
      (options?.fallbackToContextUser === false ? null : contextUserId());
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
  const promise = computeUserKey(userId);
  userKeyCache.set(userId, promise);
  void promise.then((value) => {
    if (value === undefined && userKeyCache.get(userId) === promise) {
      userKeyCache.delete(userId);
    }
  });
  return promise;
}

async function computeUserKey(userId: string): Promise<string | undefined> {
  try {
    const digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      userKeyDigestInput(userId),
    );
    return userKeyFromDigest(digest);
  } catch {
    return undefined;
  }
}

export function resetEventTrackingForTest(): void {
  rateLimiter.reset();
  pendingSends.clear();
  eventContext.identity = { status: "loading" };
  eventContext.screen = undefined;
  userKeyCache.clear();
}
