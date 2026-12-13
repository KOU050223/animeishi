import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { PressableProps } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { useThemeColors } from "@mobile/lib/theme";

type ButtonVariant = "primary" | "secondary" | "destructive";

export type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  label: string;
  variant?: ButtonVariant;
  icon?: ComponentProps<typeof Ionicons>["name"];
  loading?: boolean;
};

const VARIANT_CLASSES: Record<
  ButtonVariant,
  { button: string; label: string }
> = {
  primary: {
    button: "bg-indigo-600",
    label: "text-white",
  },
  secondary: {
    button:
      "border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800",
    label: "text-foreground",
  },
  destructive: {
    button:
      "border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950",
    label: "text-danger",
  },
};

const DISABLED_CLASSES = {
  button: "bg-slate-200 dark:bg-slate-700",
  label: "text-secondary",
} as const;

export function Button({
  label,
  variant = "primary",
  icon,
  loading = false,
  disabled,
  ...props
}: ButtonProps) {
  const colors = useThemeColors();
  const showDisabled = !!disabled && !loading;
  const classes = showDisabled ? DISABLED_CLASSES : VARIANT_CLASSES[variant];
  const spinnerColor =
    variant === "primary"
      ? colors.onPrimary
      : variant === "destructive"
        ? colors.danger
        : colors.text;
  const labelColor = showDisabled
    ? colors.textSecondary
    : variant === "primary"
      ? colors.onPrimary
      : variant === "destructive"
        ? colors.danger
        : colors.text;

  return (
    <Pressable
      className={`items-center justify-center rounded-lg px-4 py-4 ${classes.button}`}
      style={({ pressed }) => ({
        opacity: pressed || loading ? 0.6 : 1,
      })}
      disabled={disabled || loading}
      accessibilityRole="button"
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={spinnerColor} />
      ) : (
        <View className="flex-row items-center gap-1.5">
          {icon ? <Ionicons name={icon} size={17} color={labelColor} /> : null}
          <Text className={`font-semibold text-base ${classes.label}`}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
