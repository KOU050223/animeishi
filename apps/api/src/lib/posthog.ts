import type { Context } from "hono";
import {
  resolveEnvironment,
  userKeyDigestInput,
  userKeyFromDigest,
  type ServerTrackedEventName,
} from "@animeishi/observability";

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

export type PostHogBindings = {
  POSTHOG_KEY?: string;
  POSTHOG_HOST?: string;
  ENVIRONMENT?: string;
};

export async function hashedUserKey(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(userKeyDigestInput(userId)),
  );
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return userKeyFromDigest(hex);
}

export async function sendServerEvent(
  env: PostHogBindings,
  event: ServerTrackedEventName,
  userId: string,
  properties: Record<string, string> = {},
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const apiKey = env.POSTHOG_KEY?.trim();
  if (!apiKey) return false;
  const host = (env.POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST).replace(
    /\/+$/,
    "",
  );
  try {
    const res = await fetchImpl(`${host}/i/v0/e/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        event,
        distinct_id: await hashedUserKey(userId),
        timestamp: new Date().toISOString(),
        properties: {
          ...properties,
          environment: resolveEnvironment(env.ENVIRONMENT),
          platform: "server",
          // 送信元は Worker（Cloudflare の IP）なので、利用者の所在地として
          // GeoIP を引かせない。
          $geoip_disable: true,
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function captureServerEvent(
  c: Context,
  event: ServerTrackedEventName,
  userId: string,
  properties?: Record<string, string>,
): void {
  const env = (c.env ?? {}) as PostHogBindings;
  if (!env.POSTHOG_KEY?.trim()) return;
  const task = sendServerEvent(env, event, userId, properties);
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    // ExecutionContext の無い環境（テストの app.request 等）。
  }
}
