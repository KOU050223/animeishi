import { Platform } from "react-native";
import { Stack } from "expo-router";
import { useStackHeaderOptions } from "@mobile/lib/theme/stackHeaderOptions";
import { useThemeColors } from "@mobile/lib/theme";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useTranslation } from "react-i18next";

export default function LibraryLayout() {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const headerOptions = useStackHeaderOptions();
  const { showSidebar } = useResponsiveLayout();

  return (
    <Stack
      screenOptions={{
        ...headerOptions,
        headerShown: !showSidebar,
        // Android のヘッダーは不透明で headerStyle 未指定だとテーマの
        // card 色（ダークで #121212）になり、本文の colors.background と
        // 食い違う。iOS ではブラーが消えるので指定しない（issue #469）。
        headerStyle:
          Platform.OS === "android"
            ? { backgroundColor: colors.background }
            : undefined,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: t("ライブラリ"), headerLargeTitle: true }}
      />
    </Stack>
  );
}
