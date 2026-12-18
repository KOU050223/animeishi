import { useTranslation } from "react-i18next";
import { Text, View, useColorScheme } from "react-native";
import { useAnimeListStyles } from "./animeListStyles";
import {
  getPosterInitial,
  getPosterPalette,
} from "@mobile/components/anime-list/animeListUtils";
import { WorkImage } from "@mobile/components/anime-list/WorkImage";

export function AnimePoster({
  uri,
  title,
  width,
  height,
  borderRadius,
}: {
  uri: string | null | undefined;
  title: string;
  width?: number;
  height?: number;
  borderRadius?: number;
}) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  const colorScheme = useColorScheme();
  const palette = getPosterPalette(
    title,
    colorScheme === "dark" ? "dark" : "light",
  );
  const customSizeStyle =
    width !== undefined || height !== undefined || borderRadius !== undefined
      ? {
          ...(width !== undefined ? { width } : null),
          ...(height !== undefined ? { height } : null),
          ...(borderRadius !== undefined ? { borderRadius } : null),
        }
      : null;
  const isLarge = (width ?? 0) >= 150;

  const placeholder = (
    <View
      style={[
        styles.posterPlaceholder,
        customSizeStyle,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <View
        style={[
          styles.posterPlaceholderAccent,
          isLarge ? { height: 6 } : null,
          { backgroundColor: palette.accent },
        ]}
      />
      <Text
        style={[
          styles.posterInitial,
          isLarge ? { fontSize: 48, lineHeight: 56 } : null,
          { color: palette.text },
        ]}
      >
        {getPosterInitial(title)}
      </Text>
      <Text
        style={[
          styles.posterFallbackLabel,
          isLarge ? { marginTop: 6, fontSize: 11, letterSpacing: 1 } : null,
          { color: palette.text },
        ]}
      >
        ANIME
      </Text>
    </View>
  );

  return (
    <WorkImage
      uri={uri}
      style={[styles.poster, customSizeStyle]}
      placeholder={placeholder}
      accessibilityLabel={t("{{title}}のサムネイル", { title })}
    />
  );
}
