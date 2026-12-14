import { View } from "react-native";
import type { ViewProps } from "react-native";

const CARD_TONES = {
  default: "border border-border bg-surface",
  muted: "bg-surface-muted",
  primary: "border border-primary-border bg-primary-soft",
} as const;

export type CardTone = keyof typeof CARD_TONES;

export type CardProps = ViewProps & { tone?: CardTone };

export function Card({ tone = "default", className, ...props }: CardProps) {
  return (
    <View
      className={["rounded-card p-4", CARD_TONES[tone], className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}
