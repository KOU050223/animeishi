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

export function CurrentSeasonConnectCard({
  description,
  connectLabel,
  surface,
  testID,
}: {
  description: TranslationKey;
  connectLabel: TranslationKey;
  surface: AnnictFunnelSurface;
  testID?: string;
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

  return (
    <View
      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
      testID={testID ?? "current-season-connect-card"}
    >
      <View className="mb-3 flex-row items-center gap-3">
        <View className="flex-row gap-2">
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              className="h-20 w-14 items-center justify-center rounded-md bg-slate-100 dark:bg-slate-700"
            >
              <Ionicons name="tv-outline" size={20} color={colors.textMuted} />
            </View>
          ))}
        </View>
        <Text className="flex-1 text-sm leading-5 text-secondary">
          {t(description)}
        </Text>
      </View>

      {errorText && (
        <Text
          className="mb-2 text-xs text-danger"
          testID="current-season-connect-error"
        >
          {errorText}
        </Text>
      )}

      <TouchableOpacity
        onPress={onConnect}
        disabled={isConnecting}
        className="items-center rounded-lg bg-indigo-600 py-2.5"
        accessibilityRole="button"
        accessibilityLabel={isConnecting ? t("連携中...") : t(connectLabel)}
        accessibilityState={{ disabled: isConnecting, busy: isConnecting }}
      >
        {isConnecting ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <Text className="font-semibold text-white">{t(connectLabel)}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}
