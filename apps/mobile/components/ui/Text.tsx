import { Text as RNText } from "react-native";
import type { TextProps as RNTextProps } from "react-native";

// 文字スタイルの正本。サイズ・太さを変えるときはここを直す。
// 既定値はアプリ内で多かった組み合わせ（issue #808 の棚卸し）に合わせてある。
export const TEXT_VARIANTS = {
  largeTitle: "text-2xl font-bold",
  title: "text-xl font-bold",
  headline: "text-base font-semibold",
  body: "text-base",
  label: "text-sm font-semibold",
  subhead: "text-sm",
  caption: "text-xs",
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
