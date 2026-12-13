import { useEffect, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { AnnictFunnelSurface } from "@animeishi/observability";
import {
  annictErrorKey,
  useAnnictConnect,
  useAnnictConnection,
  useAnnictFunnel,
  type AnnictConnectResult,
} from "@mobile/features/annict";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import { useThemeColors } from "@mobile/lib/theme";

export function AnnictConnectionStatusRow({
  connectedLabel,
  unconnectedLabel,
  connectLabel,
  surface,
  onShowDetails,
  testID,
}: {
  connectedLabel: TranslationKey;
  unconnectedLabel: TranslationKey;
  connectLabel: TranslationKey;
  surface: AnnictFunnelSurface;
  onShowDetails?: (() => void) | undefined;
  testID?: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { isConnected, isLoading } = useAnnictConnection();
  const { connect, isConnecting } = useAnnictConnect();
  const track = useAnnictFunnel(surface);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !isConnected) {
      track("prompt_view");
    }
  }, [isLoading, isConnected, track]);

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

  if (isLoading) {
    return (
      <View
        className="flex-row items-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900"
        testID={testID ?? "annict-connection-status"}
      >
        <ActivityIndicator size="small" color={colors.primaryText} />
      </View>
    );
  }

  if (isConnected) {
    return (
      <TouchableOpacity
        className="flex-row items-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900"
        onPress={onShowDetails}
        disabled={!onShowDetails}
        accessibilityRole={onShowDetails ? "button" : "text"}
        accessibilityLabel={t(connectedLabel)}
        testID={testID ?? "annict-connection-status"}
      >
        <Ionicons name="checkmark-circle" size={16} color={colors.success} />
        <Text className="ml-2 flex-1 text-sm text-success">
          {t(connectedLabel)}
        </Text>
        {onShowDetails ? (
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        ) : null}
      </TouchableOpacity>
    );
  }

  return (
    <View
      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900"
      testID={testID ?? "annict-connection-status"}
    >
      <View className="flex-row items-center">
        <Ionicons name="link-outline" size={16} color={colors.primaryText} />
        <Text className="ml-2 flex-1 text-sm text-secondary">
          {t(unconnectedLabel)}
        </Text>
        <TouchableOpacity
          onPress={onConnect}
          disabled={isConnecting}
          className="items-center rounded-full bg-indigo-600 px-3 py-1.5"
          accessibilityRole="button"
          accessibilityLabel={isConnecting ? t("連携中...") : t(connectLabel)}
          accessibilityState={{ disabled: isConnecting, busy: isConnecting }}
        >
          {isConnecting ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Text className="text-sm font-semibold text-white">
              {t(connectLabel)}
            </Text>
          )}
        </TouchableOpacity>
      </View>
      {errorText ? (
        <Text
          className="mt-2 text-xs text-danger"
          testID="annict-connection-status-error"
        >
          {errorText}
        </Text>
      ) : null}
    </View>
  );
}
