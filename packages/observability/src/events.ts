import type { AnnictFunnelSurface } from "./funnel";

export const TRACKED_EVENTS = [
  "app_open",
  "meishi_create",
  "annict_connect_complete",
  "danime_import_complete",
  "qr_exchange_start",
  "qr_scan_start",
  "meishi_share",
  "meishi_save",
  "meishi_print_export",
  "tier_share_open",
  "tier_share",
  "tier_image_generate",
  "tier_image_save",
  "tier_work_add_open",
  "tier_work_add",
  "character_tier_open",
  "analysis_generate",
  "recommendation_generate",
  "watch_status_change",
  "work_rating_change",
  "episode_record",
  "favorite_toggle",
  "guest_cta_view",
  "guest_cta_tap",
  "guest_cta_return",
  "store_review_request",
] as const;
export type TrackedEventName = (typeof TRACKED_EVENTS)[number];

export const SERVER_TRACKED_EVENTS = ["sign_up_complete", "exchange_complete"] as const;
export type ServerTrackedEventName = (typeof SERVER_TRACKED_EVENTS)[number];

export const TRACK_EVENT_ATTRS = {
  screen: "screen",
  appVersion: "app_version",
  userKey: "user_key",
  platform: "platform",
} as const;

export const TRACK_EVENT_KEYS = {
  method: "method",
  action: "action",
  from: "from",
  to: "to",
  runType: "run_type",
  source: "source",
  surface: "surface",
  succeeded: "succeeded",
  failed: "failed",
  token: "token",
} as const;

/**
 * 属性ごとに取りうる値。from / to は視聴状態と評価の両方で使うので文字列のまま。
 * PostHog 上で集計する値なので、ここに無い値を送らないよう呼び出し側を型で縛る。
 */
export type TrackEventKeyValues = {
  method: "x" | "copy" | "image" | "url";
  action: "add" | "remove" | "record" | "unrecord";
  from: string;
  to: string;
  runType: "initial" | "regenerate";
  source: string;
  surface: AnnictFunnelSurface;
  succeeded: number;
  failed: number;
  token: string;
};

export type TrackEventValues = {
  [K in keyof typeof TRACK_EVENT_KEYS]?: TrackEventKeyValues[K] | undefined;
};

/** 属性名（snake_case）への変換と、数値の文字列化をまとめて行う。 */
export function trackEventAttributes(values: TrackEventValues): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const key of Object.keys(values) as (keyof TrackEventValues)[]) {
    const value = values[key];
    if (value !== undefined) attributes[TRACK_EVENT_KEYS[key]] = String(value);
  }
  return attributes;
}
