import { useCallback, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  MEISHI_COMPLETION_STEPS,
  MEISHI_COMPLETION_STEP_LABELS,
} from "@/features/meishi/completion";
import type { MeishiCompletionStep } from "@/features/meishi/completion";
import { useMeishiCompletion } from "@/features/meishi/useMeishiCompletion";
import type { TranslationKey } from "@/lib/i18n/keys";
import { useThemeColors } from "@/lib/theme";

const STEP_DESTINATIONS: Record<MeishiCompletionStep, Href> = {
  avatar: "/(tabs)/profile",
  displayName: "/(tabs)/profile",
  favorites: "/(tabs)/library?section=anime",
  template: "/meishi/edit",
};

const STEP_ACTION_LABELS: Record<MeishiCompletionStep, TranslationKey> = {
  avatar: "アイコンを設定する",
  displayName: "表示名を設定する",
  favorites: "推し作品を登録する",
  template: "テンプレートを選ぶ",
};

export function MeishiCompletionCard() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { missing, isComplete, isLoading, isError, reload } =
    useMeishiCompletion();

  const hasFocused = useRef(false);
  // useFocusEffect はコールバックの参照変化で購読し直すため、useCallback を残す。
  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) void reload();
      hasFocused.current = true;
    }, [reload]),
  );

  if (isLoading || isComplete || isError) return null;

  const remaining = missing
    .map((step) => t(STEP_ACTION_LABELS[step]))
    .join("・");

  return (
    <View
      className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950"
      testID="meishi-completion-card"
    >
      <Text className="text-sm font-semibold text-foreground">
        {t("名刺を完成させよう（残り {{count}} ステップ：{{steps}}）", {
          count: missing.length,
          steps: remaining,
        })}
      </Text>
      {MEISHI_COMPLETION_STEPS.map((step) => {
        const done = !missing.includes(step);
        const label = t(MEISHI_COMPLETION_STEP_LABELS[step]);
        if (done) {
          return (
            <View
              key={step}
              className="flex-row items-center py-1.5"
              accessible
              accessibilityLabel={t("{{label}} 完了", { label })}
              testID={`meishi-completion-step-done-${step}`}
            >
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={colors.success}
              />
              <Text className="ml-2 text-sm text-secondary line-through">
                {label}
              </Text>
            </View>
          );
        }
        return (
          <Pressable
            key={step}
            className="flex-row items-center py-1.5"
            onPress={() => router.push(STEP_DESTINATIONS[step])}
            accessibilityRole="button"
            accessibilityLabel={t(STEP_ACTION_LABELS[step])}
            testID={`meishi-completion-step-${step}`}
          >
            <Ionicons
              name="ellipse-outline"
              size={18}
              color={colors.textMuted}
            />
            <Text className="ml-2 flex-1 text-sm font-medium text-indigo-700 dark:text-indigo-300">
              {label}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={colors.primaryText}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
