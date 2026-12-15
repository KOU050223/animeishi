// 文字サイズの正本。className では text-body のように使い、Text の variant から参照する。
// rem 基準の text-sm などはネイティブで 0.875 倍になるため、デザインの pt と揃う px で持つ。
// 値は design/animeishi-design.pen の font-size-* と同じ。
export const fontSize = {
  largeTitle: { size: 34, lineHeight: 1.2 },
  title: { size: 20, lineHeight: 1.3 },
  headline: { size: 17, lineHeight: 1.35 },
  subtitle: { size: 16, lineHeight: 1.35 },
  body: { size: 15, lineHeight: 1.4 },
  label: { size: 14, lineHeight: 1.4 },
  subhead: { size: 13, lineHeight: 1.4 },
  caption: { size: 12, lineHeight: 1.35 },
  caption2: { size: 11, lineHeight: 1.3 },
  micro: { size: 10, lineHeight: 1.2 },
} as const;
