import type { ReactNode } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";

export function OnboardingScaffold({
  stepIndex,
  totalSteps,
  title,
  subtitle,
  children,
  footer,
  onSkip,
}: {
  stepIndex: number;
  totalSteps: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  onSkip?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <View className="px-6 pt-3">
        <View className="mb-3 flex-row items-center justify-between">
          <Text className="text-xs text-muted">
            {t("{{current}} / {{total}}", {
              current: stepIndex + 1,
              total: totalSteps,
            })}
          </Text>
          {onSkip ? (
            <TouchableOpacity
              onPress={onSkip}
              testID="onboarding-skip"
              accessibilityRole="button"
            >
              <Text className="text-sm text-muted">{t("スキップ")}</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
        </View>
        <View className="h-1.5 overflow-hidden rounded-full bg-surface-strong">
          <View
            className="h-full rounded-full bg-primary"
            style={{
              width: `${((stepIndex + 1) / totalSteps) * 100}%`,
            }}
          />
        </View>
        <Text
          className="mb-1 mt-5 text-xl font-bold text-foreground"
          testID="onboarding-title"
        >
          {title}
        </Text>
        {subtitle ? (
          <Text className="mb-3 text-sm leading-5 text-muted">{subtitle}</Text>
        ) : (
          <View className="mb-3" />
        )}
      </View>
      <View className="flex-1 px-6">{children}</View>
      {footer ? <View className="px-6 pb-3 pt-2">{footer}</View> : null}
    </SafeAreaView>
  );
}
