import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { PressableProps } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { useThemeColors } from "@mobile/lib/theme";
import type { ThemeColors } from "@mobile/lib/theme";

export type ButtonVariant = "primary" | "secondary" | "destructive";

export type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  label: string;
  variant?: ButtonVariant;
  icon?: ComponentProps<typeof Ionicons>["name"];
  loading?: boolean;
};

type ButtonStyle = {
  surface: string;
  label: string;
  /** アイコン・インジケータの色（className が効かないため色トークン名で持つ） */
  content: keyof ThemeColors;
};

const VARIANT_STYLES: Record<ButtonVariant | "disabled", ButtonStyle> = {
  primary: {
    surface: "bg-primary",
    label: "text-on-primary",
    content: "onPrimary",
  },
  secondary: {
    surface: "border border-border-strong bg-surface",
    label: "text-foreground",
    content: "text",
  },
  destructive: {
    surface: "border border-danger-border bg-danger-soft",
    label: "text-danger",
    content: "danger",
  },
  disabled: {
    surface: "bg-surface-strong",
    label: "text-secondary",
    content: "textSecondary",
  },
};

export function Button({
  label,
  variant = "primary",
  icon,
  loading = false,
  disabled,
  ...props
}: ButtonProps) {
  const colors = useThemeColors();
  const style = VARIANT_STYLES[disabled && !loading ? "disabled" : variant];
  const contentColor = colors[style.content];

  return (
    <Pressable
      className={`items-center justify-center rounded-control px-4 py-4 ${style.surface}`}
      style={({ pressed }) => ({
        opacity: pressed || loading ? 0.6 : 1,
      })}
      disabled={disabled || loading}
      accessibilityRole="button"
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={contentColor} />
      ) : (
        <View className="flex-row items-center gap-1.5">
          {icon ? (
            <Ionicons name={icon} size={17} color={contentColor} />
          ) : null}
          <Text className={`font-semibold text-base ${style.label}`}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
