import { Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { Text } from "@mobile/components/ui/Text";
import { useThemeColors } from "@mobile/lib/theme";
import { useDanimeImportEnabled } from "@mobile/lib/featureFlags/useDanimeImportEnabled";
import { WatchHistoryShareSection } from "@mobile/features/watch-history/components/WatchHistoryShareSection";

export function LibraryMoreMenuSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const danimeImportEnabled = useDanimeImportEnabled();

  function openDanimeImport() {
    onClose();
    router.push("/danime-import");
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      scrimAccessibilityLabel={t("メニューを閉じる")}
      closeButtonAccessibilityLabel={t("メニューを閉じる")}
      testID="library-more-menu-sheet"
    >
      <View className="gap-4 px-5 pt-4 pb-8">
        <Text variant="headline">{t("ライブラリの操作")}</Text>

        {danimeImportEnabled ? (
          <Pressable
            onPress={openDanimeImport}
            accessibilityRole="button"
            accessibilityLabel={t("dアニメストアからインポート")}
            testID="danime-import-button"
            className="flex-row items-center gap-3 rounded-control border border-border bg-surface px-4 py-3.5"
          >
            <Ionicons
              name="cloud-download-outline"
              size={20}
              color={colors.primary}
            />
            <View className="flex-1 gap-0.5">
              <Text variant="subtitle">{t("dアニメからインポート")}</Text>
              <Text variant="caption" tone="muted">
                {t("視聴履歴をまとめて取り込む")}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textMuted}
            />
          </Pressable>
        ) : null}

        <View className="gap-2">
          <View className="flex-row items-center gap-2">
            <Ionicons name="link-outline" size={18} color={colors.primary} />
            <Text variant="subtitle">{t("AI 共有 URL")}</Text>
          </View>
          {visible ? <WatchHistoryShareSection embedded /> : null}
        </View>
      </View>
    </BottomSheet>
  );
}
