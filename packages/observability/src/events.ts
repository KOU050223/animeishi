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
