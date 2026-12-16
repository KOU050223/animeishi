import { useEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";
import type { WatchStatusPickerProps } from "./types";
import { WatchStatusRows } from "./WatchStatusRows";
import {
  WATCH_STATUS_MENU_WIDTH,
  watchStatusMenuLayout,
  type WatchStatusMenuAnchor,
} from "./watchStatusMenuLayout";

export function WatchStatusPicker({
  visible,
  anchorRef,
  work,
  currentState,
  onClose,
  onClosed,
  onSelect,
  onClear,
  testID,
}: WatchStatusPickerProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [anchor, setAnchor] = useState<WatchStatusMenuAnchor | null>(null);
  const wasVisible = useRef(false);

  useEffect(() => {
    if (!visible) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setAnchor(null);
      });
      return () => {
        cancelled = true;
      };
    }
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
    });
  }, [visible, anchorRef]);

  useEffect(() => {
    if (visible) {
      wasVisible.current = true;
    } else if (wasVisible.current) {
      wasVisible.current = false;
      onClosed?.();
    }
  }, [visible, onClosed]);

  if (!visible) return null;

  const layout = anchor
    ? watchStatusMenuLayout({ anchor, windowWidth, windowHeight })
    : null;

  return (
    <Modal
      transparent
      visible
      animationType="fade"
      onRequestClose={onClose}
      accessibilityLabel={t("{{title}}の視聴ステータスの選択", {
        title: work.title,
      })}
    >
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("視聴ステータスの選択を閉じる")}
        />
        {anchor ? (
          <View
            className="shadow-floating"
            style={{
              position: "absolute",
              left: layout?.left ?? 0,
              top: layout?.top ?? 0,
              width: WATCH_STATUS_MENU_WIDTH,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
            testID={testID}
          >
            <ScrollView
              style={{ maxHeight: layout?.maxHeight }}
              contentContainerStyle={{ paddingVertical: 6 }}
            >
              <WatchStatusRows
                currentState={currentState}
                rowHeight={36}
                compact
                showDetails={false}
                testID={testID}
                onSelect={onSelect}
                onClear={onClear}
                onOpenDetails={() => {}}
              />
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
