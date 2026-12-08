import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@/lib/theme";
import {
  AddElementSheetContent,
  type AddElementSheetProps,
} from "./AddElementSheetContent";

export function AddElementSheet({
  visible,
  onClose,
  onPick,
  onPickAvatarImage,
  onPickAnimeImage,
}: AddElementSheetProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { height: windowHeight } = useWindowDimensions();
  if (!visible) return null;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      accessibilityViewIsModal
    >
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t("要素の追加をやめる")}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
      />
      <View style={styles.cardPosition} pointerEvents="box-none">
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <ScrollView style={{ maxHeight: windowHeight * 0.7 }}>
            <AddElementSheetContent
              onClose={onClose}
              onPick={onPick}
              onPickAvatarImage={onPickAvatarImage}
              onPickAnimeImage={onPickAnimeImage}
            />
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardPosition: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "flex-end",
    alignItems: "center",
  },
  card: {
    width: "100%",
    maxWidth: 560,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: "hidden",
  },
});
