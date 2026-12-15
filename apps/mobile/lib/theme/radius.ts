// 角丸の正本。className では rounded-control / rounded-card / rounded-sheet で使う
// （global.css 側は theme.generated.css に生成される）。値は design/animeishi-design.pen の
// radius-control / radius-card / radius-sheet と同じ。
export const radius = {
  control: 12,
  card: 14,
  sheet: 16,
} as const;

export type RadiusToken = keyof typeof radius;
