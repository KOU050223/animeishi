export const ANNICT_FUNNEL_EVENT = "annict_connect_funnel";

// ファネルの段階。
// - prompt_view   : 連携誘導 UI（ソフトゲート/連携カード）が表示された
// - cta_tap       : 連携 CTA をタップした
// - oauth_result  : OAuth フローが結果を持って終了した（result 属性参照）
export const ANNICT_FUNNEL_STEPS = ["prompt_view", "cta_tap", "oauth_result"] as const;
export type AnnictFunnelStep = (typeof ANNICT_FUNNEL_STEPS)[number];

// oauth_result ステップの結果。cancelled はユーザーが認可を中断した離脱、
// error は reason 属性で原因を分ける（state_mismatch / exchange_failed 等）。
export const ANNICT_FUNNEL_RESULTS = ["success", "cancelled", "error"] as const;
export type AnnictFunnelResult = (typeof ANNICT_FUNNEL_RESULTS)[number];

export const ANNICT_FUNNEL_SURFACES = [
  "watch_history",
  "anime_list",
  "tier_list",
  "character_tier_list",
  "custom_tier_list",
  "work_list",
  "meishi_image_library",
  "meishi_image_search",
  "home_card",
  "profile_card",
  "settings_card",
  "home_current_season",
  "profile_header",
  "work_detail_sheet",
  "work_page",
  "analysis",
  "onboarding",
] as const;
export type AnnictFunnelSurface = (typeof ANNICT_FUNNEL_SURFACES)[number];

export function normalizeAnnictFunnelSurface(
  raw: string | null | undefined,
): AnnictFunnelSurface | undefined {
  return ANNICT_FUNNEL_SURFACES.includes(raw as AnnictFunnelSurface)
    ? (raw as AnnictFunnelSurface)
    : undefined;
}

export const ANNICT_FUNNEL_ATTRS = {
  step: "annict.step",
  surface: "annict.surface",
  result: "annict.result",
  reason: "annict.reason",
  userKey: "annict.user_key",
} as const;
