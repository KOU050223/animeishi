import { useEffect, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { AnnictFunnelSurface } from "@animeishi/observability";
import {
  annictErrorKey,
  useAnnictConnect,
  useAnnictFunnel,
  type AnnictConnectResult,
} from "@mobile/features/annict";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import { useThemeColors } from "@mobile/lib/theme";

export function AnnictSoftGate({
  description,
  surface,
  testID,
  variant = "full",
}: {
  description: TranslationKey;
  surface: AnnictFunnelSurface;
  testID?: string;
  variant?: "full" | "compact";
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { connect, isConnecting } = useAnnictConnect();
  const track = useAnnictFunnel(surface);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    track("prompt_view");
  }, [track]);

  const onConnect = async () => {
    setErrorText(null);
    track("cta_tap");
    const result: AnnictConnectResult = await connect({ surface });
    if (result.status === "cancelled") {
      setErrorText(t("連携をキャンセルしました"));
    } else if (result.status === "error") {
      setErrorText(t(annictErrorKey(result.reason)));
    }
  };

  const connectButton = (className: string) => (
    <TouchableOpacity
      onPress={onConnect}
      disabled={isConnecting}
      className={className}
      accessibilityRole="button"
      accessibilityLabel={isConnecting ? t("連携中...") : t("連携する")}
      accessibilityState={{ disabled: isConnecting, busy: isConnecting }}
    >
      {isConnecting ? (
        <ActivityIndicator color={colors.onPrimary} />
      ) : (
        <Text className="font-semibold text-white">{t("連携する")}</Text>
      )}
    </TouchableOpacity>
  );

  if (variant === "compact") {
    return (
      <View
        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
        testID={testID ?? "annict-soft-gate"}
      >
        <View className="flex-row items-start gap-2">
          <Ionicons name="link-outline" size={16} color={colors.primaryText} />
          <Text className="flex-1 text-sm leading-5 text-secondary">
            {t(description)}
          </Text>
        </View>

        {errorText && (
          <Text
            className="mt-2 text-xs text-danger"
            testID="annict-soft-gate-error"
          >
            {errorText}
          </Text>
        )}

        {connectButton("mt-3 items-center rounded-lg bg-indigo-600 py-2.5")}
      </View>
    );
  }

  return (
    <View
      className="items-center justify-center px-8 py-16"
      testID={testID ?? "annict-soft-gate"}
    >
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-indigo-50 dark:bg-indigo-950">
        <Ionicons name="link-outline" size={28} color={colors.primaryText} />
      </View>

      <Text className="mb-2 text-center text-lg font-bold text-foreground">
        {t("Annict 連携が必要です")}
      </Text>
      <Text className="mb-6 text-center text-sm leading-5 text-muted">
        {t(description)}
      </Text>

      {errorText && (
        <Text
          className="mb-4 text-center text-sm text-danger"
          testID="annict-soft-gate-error"
        >
          {errorText}
        </Text>
      )}

      {connectButton("w-full items-center rounded-xl bg-indigo-600 py-3")}
    </View>
  );
}
