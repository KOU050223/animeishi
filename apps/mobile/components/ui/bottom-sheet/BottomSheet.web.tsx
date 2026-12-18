import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useThemeColors } from "@mobile/lib/theme";
import { radius } from "@mobile/lib/theme/radius";
import { shadow } from "@mobile/lib/theme/shadow";
import type { BottomSheetProps } from "./types";

const DEFAULT_DIALOG_MAX_WIDTH = 880;

/**
 * Web: universal 層の Web 対応はまだ experimental のため、従来どおり
 * Modal + スクリム構成のシート／ダイアログを使う（各シートで重複していた
 * スクリム・カードの枠をここに集約する）。
 */
export function BottomSheet({
  visible,
  onClose,
  onClosed,
  children,
  scrimAccessibilityLabel,
  closeButtonAccessibilityLabel,
  webPresentation = "sheet",
  webDialogMaxWidth = DEFAULT_DIALOG_MAX_WIDTH,
  testID,
}: BottomSheetProps) {
  const colors = useThemeColors();
  const isDialog = webPresentation === "dialog";
  return (
    <Modal
      transparent
      visible={visible}
      animationType={isDialog ? "fade" : "slide"}
      onRequestClose={onClose}
      onDismiss={onClosed}
    >
      <View
        style={{
          flex: 1,
          justifyContent: isDialog ? "center" : "flex-end",
          alignItems: "center",
          ...(isDialog ? { padding: 24 } : null),
        }}
      >
        {/* 背景（タップで閉じる）とカードは兄弟にする。背景 Pressable の
            中にカードを入れると Web で <button> の入れ子になり、内側の
            ボタンや背景タップがブラウザによって効かなくなる（issue #504 と
            同じ構造。issue #529）。カード内を押しても背景にイベントは
            届かない（兄弟なので伝搬しない）。 */}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={scrimAccessibilityLabel}
          accessibilityViewIsModal
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
        <View
          testID={testID}
          style={
            isDialog
              ? {
                  backgroundColor: colors.surface,
                  borderRadius: radius.sheet,
                  borderWidth: 1,
                  borderColor: colors.border,
                  width: "100%",
                  maxWidth: webDialogMaxWidth,
                  overflow: "hidden",
                  boxShadow: `${shadow.floating} ${colors.shadowFloating}`,
                }
              : {
                  backgroundColor: colors.surface,
                  borderTopLeftRadius: radius.sheet,
                  borderTopRightRadius: radius.sheet,
                  width: "100%",
                  maxWidth: 560,
                }
          }
        >
          {closeButtonAccessibilityLabel ? (
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={closeButtonAccessibilityLabel}
              testID={testID ? `${testID}-close` : undefined}
              style={{
                position: "absolute",
                top: isDialog ? 12 : 8,
                right: isDialog ? 12 : 8,
                zIndex: 1,
                padding: 8,
              }}
            >
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}
