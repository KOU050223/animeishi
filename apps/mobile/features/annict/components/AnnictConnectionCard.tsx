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
import { confirm } from "@mobile/lib/dialog";
import { useThemeColors } from "@mobile/lib/theme";

export function AnnictConnectionCard({
  surface,
}: {
  surface: AnnictFunnelSurface;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { isConnected, isLoading } = useAnnictConnection();
  const { connect, disconnect, isConnecting } = useAnnictConnect();
  const track = useAnnictFunnel(surface);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isLoading && !isConnected) {
      track("prompt_view");
    }
  }, [isLoading, isConnected, track]);

  const onConnect = async () => {
    setMessage(null);
    track("cta_tap");
    const result: AnnictConnectResult = await connect({ surface });
    if (result.status === "success") {
      setMessage({ type: "success", text: t("Annict と連携しました") });
    } else if (result.status === "cancelled") {
      setMessage({ type: "error", text: t("連携をキャンセルしました") });
    } else {
      setMessage({ type: "error", text: t(annictErrorKey(result.reason)) });
    }
  };

  const onDisconnect = () => {
    confirm(
      t("Annict 連携"),
      t("連携を解除する"),
      () => {
        void disconnect()
          .then(() => setMessage(null))
          .catch(() =>
            setMessage({
              type: "error",
              text: t("予期しないエラーが発生しました"),
            }),
          );
      },
      {
        confirmLabel: t("連携を解除する"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  };

  return (
    <View className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
      <View className="mb-2 flex-row items-center">
        <Ionicons name="link-outline" size={18} color={colors.primaryText} />
        <Text className="ml-2 font-semibold text-foreground">
          {t("Annict 連携")}
        </Text>
      </View>

      <Text className="mb-3 text-xs leading-5 text-muted">
        {t(
          "Annict と連携すると、視聴記録があなたのアニメ名刺に反映されます。記録は Annict 側で管理されます。",
        )}
      </Text>

      <View className="mb-3 flex-row items-center">
        <Ionicons
          name={isConnected ? "checkmark-circle" : "ellipse-outline"}
          size={18}
          color={isConnected ? colors.success : colors.textMuted}
        />
        <Text
          className={`ml-2 text-sm ${
            isConnected ? "text-success" : "text-muted"
          }`}
        >
          {isConnected ? t("Annict と連携済み") : t("未連携")}
        </Text>
      </View>

      {message && (
        <Text
          className={`mb-3 text-sm ${
            message.type === "success" ? "text-success" : "text-danger"
          }`}
          testID="annict-message"
        >
          {message.text}
        </Text>
      )}

      {isLoading ? (
        <ActivityIndicator color={colors.primaryText} />
      ) : isConnected ? (
        <View>
          <Text className="mb-3 text-xs leading-5 text-muted">
            {t(
              "連携を解除すると、アニ名刺で Annict の視聴履歴を表示できなくなります。Annict 側の記録は削除されません。",
            )}
          </Text>
          <TouchableOpacity
            onPress={onDisconnect}
            className="items-center rounded-lg border border-red-300 dark:border-red-800 py-3"
            accessibilityRole="button"
          >
            <Text className="font-semibold text-danger">
              {t("連携を解除する")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          onPress={onConnect}
          disabled={isConnecting}
          className="items-center rounded-lg bg-indigo-600 py-3"
          accessibilityRole="button"
          accessibilityLabel={
            isConnecting ? t("連携中...") : t("Annict と連携する")
          }
          accessibilityState={{ disabled: isConnecting, busy: isConnecting }}
        >
          {isConnecting ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text className="font-semibold text-white">
              {t("Annict と連携する")}
            </Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}
