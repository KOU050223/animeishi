import { useEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";
import type { WatchStatusPickerProps } from "./types";
import { WatchStatusRows } from "./WatchStatusRows";

const MENU_WIDTH = 220;
const MENU_ESTIMATED_HEIGHT = 246;
const MENU_GAP = 4;
const SCREEN_PADDING = 8;

type AnchorRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function WatchStatusPicker({
  visible,
  anchorRef,
  work: _work,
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
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);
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

  const left = anchor
    ? Math.max(
        SCREEN_PADDING,
        Math.min(anchor.x, windowWidth - MENU_WIDTH - SCREEN_PADDING),
      )
    : SCREEN_PADDING;
  const belowTop = anchor ? anchor.y + anchor.height + MENU_GAP : 0;
  const aboveTop = anchor ? anchor.y - MENU_ESTIMATED_HEIGHT - MENU_GAP : 0;
  const fitsBelow = belowTop + MENU_ESTIMATED_HEIGHT <= windowHeight;
  const top =
    anchor == null ? 0 : fitsBelow || aboveTop < 0 ? belowTop : aboveTop;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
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
              left,
              top,
              width: MENU_WIDTH,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              paddingVertical: 6,
            }}
            testID={testID}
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
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
