import { colors } from "./colors";
import type { ThemeColors } from "./colors";
import { radius } from "./radius";

// Tailwind のユーティリティ名（bg-foreground など）。キー名と違うものだけ書く。
const TW_COLOR_NAME: Partial<Record<keyof ThemeColors, string>> = {
  text: "foreground",
  textSecondary: "secondary",
  textMuted: "muted",
};

function kebab(key: string): string {
  return key.replaceAll(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

export function twColorName(key: keyof ThemeColors): string {
  return TW_COLOR_NAME[key] ?? kebab(key);
}

function colorDecls(scheme: ThemeColors, indent: string): string {
  return (Object.keys(scheme) as (keyof ThemeColors)[])
    .map((key) => `${indent}--color-${twColorName(key)}: ${scheme[key]};`)
    .join("\n");
}

/** theme.generated.css の中身。lib/theme/themeCss.unit.test.ts が書き出す。 */
export function renderThemeCss(): string {
  const radiusDecls = Object.entries(radius)
    .map(([name, px]) => `  --radius-${name}: ${px}px;`)
    .join("\n");
  return `/* 生成物。手で編集しない。
   正本は packages/shared/src/themeColors.ts と apps/mobile/lib/theme/radius.ts。
   更新は vp run @animeishi/mobile#theme:generate */
@theme {
${colorDecls(colors.light, "  ")}
${radiusDecls}
}

@media (prefers-color-scheme: dark) {
  :root {
${colorDecls(colors.dark, "    ")}
  }
}
`;
}
