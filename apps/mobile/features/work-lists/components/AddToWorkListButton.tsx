import { TouchableOpacity } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

export function AddToWorkListButton({
  onPress,
  disabled,
  title,
  style,
  testID,
}: {
  onPress: () => void;
  disabled?: boolean;
  title: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      hitSlop={HIT_SLOP}
      style={[
        {
          width: 36,
          height: 36,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={t("{{title}}をリストに追加", { title })}
      testID={testID}
    >
      <Ionicons name="bookmark-outline" size={20} color={colors.textMuted} />
    </TouchableOpacity>
  );
}
