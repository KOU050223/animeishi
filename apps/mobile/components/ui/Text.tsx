import { Text as RNText } from "react-native";
import type { TextProps as RNTextProps } from "react-native";

// 文字スタイルの正本。太さを変えるときはここ、サイズは lib/theme/typography.ts を直す。
// 組み合わせは design/animeishi-design.pen で使っているものに合わせてある。
export const TEXT_VARIANTS = {
  largeTitle: "text-large-title font-bold",
  title: "text-title font-bold",
  headline: "text-headline font-semibold",
  subtitle: "text-subtitle font-semibold",
  body: "text-body",
  label: "text-label font-semibold",
  subhead: "text-subhead",
  caption: "text-caption",
  caption2: "text-caption2",
  micro: "text-micro font-semibold",
} as const;

export const TEXT_TONES = {
  default: "text-foreground",
  secondary: "text-secondary",
  muted: "text-muted",
  primary: "text-primary-text",
  danger: "text-danger",
  success: "text-success-text",
  onPrimary: "text-on-primary",
} as const;

export type TextVariant = keyof typeof TEXT_VARIANTS;
export type TextTone = keyof typeof TEXT_TONES;

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  tone?: TextTone;
};

/**
 * className には余白・配置だけを渡す。サイズや色を足すと variant / tone と
 * 衝突し、どちらが勝つかは CSS の出力順で決まる。
 */
export function Text({
  variant = "body",
  tone = "default",
  className,
  ...props
}: TextProps) {
  return (
    <RNText
      className={[TEXT_VARIANTS[variant], TEXT_TONES[tone], className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}
