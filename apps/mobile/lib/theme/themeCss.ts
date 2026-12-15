import { colors } from "./colors";
import type { ThemeColors } from "./colors";
import { radius } from "./radius";
import { shadow } from "./shadow";
import { fontSize } from "./typography";

// Tailwind のユーティリティ名（bg-foreground など）。キー名と違うものだけ書く。
const TW_COLOR_NAME: Partial<Record<keyof ThemeColors, string>> = {
  text: "foreground",
  textSecondary: "secondary",
  textMuted: "muted",
  textFaint: "faint",
};

function kebab(key: string): string {
  return key.replaceAll(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function twColorName(key: keyof ThemeColors): string {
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
  const fontSizeDecls = Object.entries(fontSize)
    .map(
      ([name, { size, lineHeight }]) =>
        `  --text-${kebab(name)}: ${size}px;\n  --text-${kebab(name)}--line-height: ${lineHeight};`,
    )
    .join("\n");
  const shadowDecls = Object.entries(shadow)
    .map(
      ([name, geometry]) =>
        `  --shadow-${name}: ${geometry} var(--color-shadow-${name});`,
    )
    .join("\n");
  return `/* 生成物。手で編集しない。
   正本は packages/shared/src/themeColors.ts と apps/mobile/lib/theme/ の radius.ts・typography.ts・shadow.ts。
   更新は vp run @animeishi/mobile#theme:generate */
@theme {
${colorDecls(colors.light, "  ")}
${radiusDecls}
${fontSizeDecls}
${shadowDecls}
}

@media (prefers-color-scheme: dark) {
  :root {
${colorDecls(colors.dark, "    ")}
  }
}
`;
}
