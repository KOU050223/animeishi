// 角丸の正本。className では rounded-control / rounded-card / rounded-sheet で使う
// （global.css 側は theme.generated.css に生成される）。
export const radius = {
  control: 8,
  card: 12,
  sheet: 16,
} as const;

export type RadiusToken = keyof typeof radius;
