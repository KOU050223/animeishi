import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { modalSheetBottomPadding } from "@mobile/lib/modalSheetPadding";
import { WorkAddSheet } from "@mobile/features/tier-lists/components/WorkAddSheet";
import { AnnictSoftGate } from "@mobile/features/annict/components/AnnictSoftGate";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import { useThemeColors } from "@mobile/lib/theme";
import type { TierItem } from "@mobile/features/tier-lists/types";

const NO_EXISTING = new Set<number>();

export function CharacterTierWorkPicker({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (work: TierItem) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { canBrowseWorks, isLoading } = useWorkCatalogAccess();

  if (canBrowseWorks) {
    return (
      <WorkAddSheet
        visible={visible}
        onClose={onClose}
        onAdd={onSelect}
        existingWorkIds={NO_EXISTING}
        heading={t("作品を選ぶ")}
        description={t(
          "キャラクター Tier 表を作る作品のタイトルを検索してください",
        )}
        actionLabel={t("選ぶ")}
        scrimAccessibilityLabel={t("作品の選択をやめる")}
      />
    );
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          alignItems: "center",
        }}
      >
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("作品の選択をやめる")}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
        <Pressable
          onPress={() => {}}
          accessibilityRole="none"
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            padding: 16,
            paddingBottom: modalSheetBottomPadding(32),
            width: "100%",
            maxWidth: 560,
          }}
        >
          {isLoading ? (
            <View style={{ alignItems: "center", paddingVertical: 24 }}>
              <ActivityIndicator color={colors.textMuted} />
            </View>
          ) : (
            <AnnictSoftGate
              variant="compact"
              description="キャラクター Tier 表の作成には Annict との連携が必要です。連携すると作品のキャラクターを並べ替えられます。"
              surface="character_tier_list"
            />
          )}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("閉じる")}
            testID="character-tier-picker-close"
            style={{
              marginTop: 12,
              paddingVertical: 12,
              borderRadius: 8,
              backgroundColor: colors.surfaceMuted,
              alignItems: "center",
            }}
          >
            <Text style={{ fontWeight: "600", color: colors.text }}>
              {t("閉じる")}
            </Text>
          </Pressable>
        </Pressable>
      </View>
    </Modal>
  );
}
