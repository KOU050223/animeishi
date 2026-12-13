const TIER_LABEL_TEXT_DARK = "#1f2937";
const TIER_LABEL_TEXT_LIGHT = "#ffffff";

// WCAG 2.x の相対輝度（#RRGGBB 以外はパース不能として null）。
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
