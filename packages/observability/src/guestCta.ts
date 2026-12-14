export const GUEST_CTA_SOURCES = [
  "profile",
  "share_tier_list",
  "share_character_tier_list",
  "share_custom_tier_list",
  "share_work_list",
  "share_watch_history",
  "share_season_best",
] as const;
export type GuestCtaSource = (typeof GUEST_CTA_SOURCES)[number];

export const GUEST_CTA_SOURCE_PARAM = "from";

export function normalizeGuestCtaSource(
  raw: string | null | undefined,
): GuestCtaSource | undefined {
  return GUEST_CTA_SOURCES.includes(raw as GuestCtaSource) ? (raw as GuestCtaSource) : undefined;
}
