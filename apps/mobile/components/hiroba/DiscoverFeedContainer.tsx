import type { ReactNode } from "react";
import { ActivityIndicator, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Text } from "@mobile/components/ui";
import { ApiRequestError } from "@mobile/lib/apiError";
import { alert } from "@mobile/lib/dialog";
import { useThemeColors } from "@mobile/lib/theme";

export function resolveDiscoverTotalCount({
  isLoading,
  isError,
  itemCount,
  firstPageTotal,
  hasData,
}: {
  isLoading: boolean;
  isError: boolean;
  itemCount: number;
  firstPageTotal: number | undefined;
  hasData: boolean;
}): number | null {
  if (isLoading || (isError && itemCount === 0) || !hasData) return null;
  return firstPageTotal ?? itemCount;
}

export function showDiscoverLikeError(t: TFunction, error: unknown): void {
  alert(
    t("いいねできませんでした"),
    error instanceof ApiRequestError
      ? t(error.message, { defaultValue: error.message })
      : t("いいねの更新に失敗しました"),
    { okLabel: "OK" },
  );
}

export function DiscoverFeedContainer({
  isLoading,
  showError,
  errorMessage,
  retryTestID,
  onRetry,
  children,
}: {
  isLoading: boolean;
  showError: boolean;
  errorMessage: string;
  retryTestID: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  }

  if (showError) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Text tone="muted" className="mb-4 text-center">
          {errorMessage}
        </Text>
        <TouchableOpacity
          className="rounded-control bg-primary px-6 py-3"
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={t("再読み込み")}
          testID={retryTestID}
        >
          <Text tone="onPrimary" className="font-semibold">
            {t("再読み込み")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return children;
}

export function DiscoverListEmpty({ message }: { message: string }) {
  return (
    <View className="items-center justify-center py-16">
      <Text tone="muted" className="text-center">
        {message}
      </Text>
    </View>
  );
}

export function DiscoverListFooter() {
  const colors = useThemeColors();
  return (
    <View className="py-4">
      <ActivityIndicator color={colors.primaryText} />
    </View>
  );
}
