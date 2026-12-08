import { useTranslation } from "react-i18next";
import { Text, View, useColorScheme } from "react-native";
import { getPosterPalette } from "./animeListUtils";
import { WorkImage } from "./WorkImage";

export function WorkThumbnail({
  uri,
  title,
  width = 48,
  height = 64,
  radius = 4,
}: {
  uri: string | null | undefined;
  title?: string;
  width?: number;
  height?: number;
  radius?: number;
}) {
  const { t } = useTranslation();
  const colorScheme = useColorScheme();
  const label = title?.trim() || t("作品");
  const palette = getPosterPalette(
    label,
    colorScheme === "dark" ? "dark" : "light",
  );
  const fontSize = width < 32 ? 8 : 10;
  const lineHeight = width < 32 ? 10 : 12;

  const containerStyle = {
    width,
    height,
    borderRadius: radius,
  };

  return (
    <WorkImage
      uri={uri}
      style={[containerStyle, { backgroundColor: palette.bg }]}
      accessibilityLabel={t("{{title}}のサムネイル", { title: label })}
      placeholder={
        <View
          style={{
            ...containerStyle,
            backgroundColor: palette.bg,
            borderColor: palette.border,
            borderWidth: 1,
            padding: width < 32 ? 2 : 4,
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <Text
            style={{
              color: palette.text,
              fontSize,
              lineHeight,
              fontWeight: "700",
            }}
            numberOfLines={Math.max(2, Math.floor((height - 6) / lineHeight))}
          >
            {label}
          </Text>
        </View>
      }
    />
  );
}
