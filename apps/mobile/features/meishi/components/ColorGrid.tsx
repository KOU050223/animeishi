import { Pressable, ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { COLOR_PALETTE } from "@mobile/features/meishi/defaults";
import { useThemeColors } from "@mobile/lib/theme";

export function ColorGrid({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const colors = useThemeColors();
  const { t } = useTranslation();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
    >
      {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list -- 固定の色パレットで件数が少ない */}
      {COLOR_PALETTE.map(({ value: c, name }) => {
        const selected = c.toLowerCase() === value.toLowerCase();
        return (
          <Pressable
            key={c}
            onPress={() => onChange(c)}
            accessibilityRole="button"
            accessibilityLabel={t(name)}
            accessibilityState={{ selected }}
            {...selectionAccessibilityProps(selected)}
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              backgroundColor: c,
              borderWidth: selected ? 2 : 1,
              borderColor: selected ? colors.primaryBorder : colors.border,
              outlineColor: colors.primaryBorder,
              outlineStyle: "solid",
              outlineWidth: selected ? 2 : 0,
              outlineOffset: 1,
            }}
          />
        );
      })}
    </ScrollView>
  );
}
