import type { TierRow } from "./types";

export const TIER_LABEL_MAX_LENGTH = 24;

export function tierLabelError(label: string): string | null {
  const trimmed = label.trim();
  if (trimmed.length === 0) return "tier 名を入力してください";
  if (trimmed.length > TIER_LABEL_MAX_LENGTH) {
    return `tier 名は${TIER_LABEL_MAX_LENGTH}文字以内で入力してください`;
  }
  return null;
}

export function renameTier(
  tiers: TierRow[],
  tierKey: string,
  label: string,
): TierRow[] {
  const trimmed = label.trim();
  const target = tiers.find((tier) => tier.key === tierKey);
  if (!target || target.label === trimmed) return tiers;
  return tiers.map((tier) =>
    tier.key === tierKey ? { ...tier, label: trimmed } : tier,
  );
}

export function tierLabelFontSize(label: string, baseSize: number): number {
  const len = label.length;
  if (len <= 4) return baseSize;
  if (len <= 12) return Math.max(10, Math.round(baseSize * 0.8));
  return Math.max(8, Math.round(baseSize * 0.6));
}

export { tierLabelTextColor } from "@animeishi/shared";
