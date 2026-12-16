import { useTranslation } from "react-i18next";
import { TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useThemeColors } from "@mobile/lib/theme";

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

export function FavoriteButton({
  isFavorite,
  disabled,
  onPress,
  title,
}: {
  isFavorite: boolean;
  disabled: boolean;
  onPress: () => void;
  title: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      hitSlop={HIT_SLOP}
      className="h-9 w-9 items-center justify-center"
      accessibilityRole="button"
      accessibilityState={{ selected: isFavorite, disabled }}
      {...selectionAccessibilityProps(isFavorite)}
      accessibilityLabel={t("{{title}}の推し登録を切り替える", { title })}
    >
      <Ionicons
        name={isFavorite ? "heart" : "heart-outline"}
        size={20}
        color={isFavorite ? colors.favorite : colors.textMuted}
      />
    </TouchableOpacity>
  );
}
