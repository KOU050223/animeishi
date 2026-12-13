import { Pressable, StyleSheet } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useThemeColors } from "@mobile/lib/theme";

export type BackButtonProps = {
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
};

export function BackButton({
  onPress,
  accessibilityLabel,
  testID,
  className,
  style,
}: BackButtonProps) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      {...(className !== undefined ? { className } : {})}
      style={[styles.hitbox, style]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      <Ionicons name="chevron-back" size={28} color={colors.primaryText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // iOS HIG の最小タップ領域（44x44pt）を確保する。狭くすると
  // アイコンより押しにくいボタンに戻ってしまう。
  hitbox: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
