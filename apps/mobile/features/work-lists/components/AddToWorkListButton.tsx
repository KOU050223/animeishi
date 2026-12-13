import { TouchableOpacity } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";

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
      style={[
        {
          width: 36,
          height: 36,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 18,
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: colors.border,
        },
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={t("{{title}}をリストに追加", { title })}
      testID={testID}
    >
      <Ionicons name="bookmark-outline" size={18} color={colors.primaryText} />
    </TouchableOpacity>
  );
}
