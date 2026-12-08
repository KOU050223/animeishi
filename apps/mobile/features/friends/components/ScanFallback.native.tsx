import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ScanFallbackProps } from "./ScanFallback";

export function ScanFallback({ reason, onRetry }: ScanFallbackProps) {
  const { t } = useTranslation();
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Text className="text-secondary text-center mb-4">
        {reason === "denied"
          ? t("QR コードをスキャンするにはカメラの許可が必要です")
          : t("カメラを起動できませんでした")}
      </Text>
      {onRetry ? (
        <TouchableOpacity
          className="bg-indigo-600 rounded-lg px-6 py-3"
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={
            reason === "denied" ? t("カメラの使用を許可") : t("再試行")
          }
          testID="scan-fallback-retry"
        >
          <Text className="text-white font-semibold">
            {reason === "denied" ? t("カメラを許可") : t("再試行")}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
