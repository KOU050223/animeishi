import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "@mobile/components/ui";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import {
  MEISHI_COMPLETION_STEPS,
  MEISHI_COMPLETION_STEP_LABELS,
} from "@mobile/features/meishi/completion";
import type { MeishiCompletionStep } from "@mobile/features/meishi/completion";
import { useMeishiCompletion } from "@mobile/features/meishi/useMeishiCompletion";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import { useThemeColors } from "@mobile/lib/theme";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";

const STEP_DESTINATIONS: Record<MeishiCompletionStep, Href> = {
  avatar: "/profile-edit",
  displayName: "/profile-edit",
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const { missing, isComplete, isLoading, isError, reload } =
    useMeishiCompletion();

  useRefetchOnRefocus(() => {
    void reload();
  });

  if (isLoading || isComplete || isError) return null;

  const summary = t("名刺の完成まであと {{count}} 項目", {
    count: missing.length,
  });

  const navigateToStep = (step: MeishiCompletionStep) => {
    setSheetOpen(false);
    router.push(STEP_DESTINATIONS[step]);
  };

  return (
    <>
      <Pressable
        className="flex-row items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-3"
        onPress={() => setSheetOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={summary}
        testID="meishi-completion-card"
      >
        <View className="h-8 w-8 items-center justify-center">
          <Ionicons name="id-card-outline" size={18} color={colors.primary} />
        </View>
        <Text variant="body" className="flex-1">
          {summary}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      {sheetOpen && (
        <BottomSheet
          visible
          onClose={() => setSheetOpen(false)}
          scrimAccessibilityLabel={t("名刺の完成案内を閉じる")}
          testID="meishi-completion-sheet"
        >
          <View className="px-6 pb-10 pt-6">
            <Text variant="headline" className="mb-1">
              {t("名刺を完成させよう")}
            </Text>
            <Text variant="subhead" tone="muted" className="mb-4">
              {summary}
            </Text>
            {MEISHI_COMPLETION_STEPS.map((step) => {
              const done = !missing.includes(step);
              const label = t(MEISHI_COMPLETION_STEP_LABELS[step]);
              if (done) {
                return (
                  <View
                    key={step}
                    className="flex-row items-center py-2.5"
                    accessible
                    accessibilityLabel={t("{{label}} 完了", { label })}
                    testID={`meishi-completion-step-done-${step}`}
                  >
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={colors.success}
                    />
                    <Text
                      variant="body"
                      tone="secondary"
                      className="ml-2.5 line-through"
                    >
                      {label}
                    </Text>
                  </View>
                );
              }
              return (
                <Pressable
                  key={step}
                  className="flex-row items-center py-2.5"
                  onPress={() => navigateToStep(step)}
                  accessibilityRole="button"
                  accessibilityLabel={t(STEP_ACTION_LABELS[step])}
                  testID={`meishi-completion-step-${step}`}
                >
                  <Ionicons
                    name="ellipse-outline"
                    size={20}
                    color={colors.textMuted}
                  />
                  <Text
                    variant="body"
                    tone="primary"
                    className="ml-2.5 flex-1 font-medium"
                  >
                    {label}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={colors.primaryText}
                  />
                </Pressable>
              );
            })}
          </View>
        </BottomSheet>
      )}
    </>
  );
}
