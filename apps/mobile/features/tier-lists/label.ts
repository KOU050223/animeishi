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

const TIER_LABEL_TEXT_DARK = "#1f2937";
const TIER_LABEL_TEXT_LIGHT = "#ffffff";

// WCAG 2.x の相対輝度。tier.color は #RRGGBB 固定（サーバの tierRowSchema
// と同じ形式）なので、それ以外はパース不能として null を返す。
// https://www.w3.org/TR/WCAG/#dfn-relative-luminance
function relativeLuminance(color: string): number | null {
  const match = /^#([0-9a-fA-F]{6})$/.exec(color.trim());
  if (!match || !match[1]) return null;
  const n = parseInt(match[1], 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * channel((n >> 16) & 0xff) +
    0.7152 * channel((n >> 8) & 0xff) +
    0.0722 * channel(n & 0xff)
  );
}

function contrastRatio(l1: number, l2: number): number {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export function tierLabelTextColor(backgroundColor: string): string {
  const bg = relativeLuminance(backgroundColor);
  if (bg === null) return TIER_LABEL_TEXT_DARK;
  const dark = relativeLuminance(TIER_LABEL_TEXT_DARK) ?? 0;
  return contrastRatio(bg, dark) >= contrastRatio(bg, 1)
    ? TIER_LABEL_TEXT_DARK
    : TIER_LABEL_TEXT_LIGHT;
}
