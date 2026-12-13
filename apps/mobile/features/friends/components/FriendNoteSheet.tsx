import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { Input } from "@mobile/components/ui";
import { useThemeColors } from "@mobile/lib/theme";

const FRIEND_NOTE_MAX_LENGTH = 500;

export function FriendNoteSheet({
  visible,
  initialValue,
  saving = false,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  initialValue: string;
  saving?: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [value, setValue] = useState(initialValue);
  const [prevSync, setPrevSync] = useState({ visible, initialValue });
  if (prevSync.visible !== visible || prevSync.initialValue !== initialValue) {
    setPrevSync({ visible, initialValue });
    if (visible) setValue(initialValue);
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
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
            accessibilityLabel={t("メモの編集をやめる")}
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
              paddingBottom: 32 + (initialWindowMetrics?.insets.bottom ?? 0),
              width: "100%",
              maxWidth: 560,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "bold",
                marginBottom: 4,
                color: colors.text,
              }}
            >
              {t("メモを編集")}
            </Text>
            <Text
              style={{
                fontSize: 12,
                marginBottom: 12,
                color: colors.textMuted,
              }}
            >
              {t("自分だけが見えるメモです")}
            </Text>
            <Input
              value={value}
              onChangeText={setValue}
              multiline
              autoFocus
              maxLength={FRIEND_NOTE_MAX_LENGTH}
              placeholder={t("この人のことを覚えておくメモ")}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 8,
                padding: 12,
                minHeight: 120,
                textAlignVertical: "top",
                fontSize: 16,
                color: colors.text,
              }}
            />
            <Text
              style={{
                fontSize: 12,
                marginTop: 4,
                textAlign: "right",
                color: colors.textMuted,
              }}
            >
              {value.length}/{FRIEND_NOTE_MAX_LENGTH}
            </Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t("キャンセル")}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 8,
                  backgroundColor: colors.surfaceMuted,
                  alignItems: "center",
                }}
              >
                <Text style={{ fontWeight: "600", color: colors.text }}>
                  {t("キャンセル")}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onSubmit(value)}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={t("保存")}
                accessibilityState={{ disabled: saving }}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 8,
                  backgroundColor: colors.primary,
                  alignItems: "center",
                  opacity: saving ? 0.6 : 1,
                }}
              >
                <Text style={{ fontWeight: "600", color: colors.onPrimary }}>
                  {saving ? t("保存中…") : t("保存")}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
