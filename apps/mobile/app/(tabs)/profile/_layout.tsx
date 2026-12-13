import { Platform } from "react-native";
import { Stack } from "expo-router";
import { useStackHeaderOptions } from "@mobile/lib/theme/stackHeaderOptions";
import { useThemeColors } from "@mobile/lib/theme";
import { useTranslation } from "react-i18next";

export default function ProfileLayout() {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const headerOptions = useStackHeaderOptions();

  return (
    <Stack
      screenOptions={{
        ...headerOptions,
        // Android のヘッダーは不透明で headerStyle 未指定だとテーマの
        // card 色（ダークで #121212）になり、本文の colors.backgroundMuted と
        // 食い違う。iOS ではブラーが消えるので指定しない（issue #491）。
        headerStyle:
          Platform.OS === "android"
            ? { backgroundColor: colors.backgroundMuted }
            : undefined,
        contentStyle: { backgroundColor: colors.backgroundMuted },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: t("プロフィール"), headerLargeTitle: true }}
      />
    </Stack>
  );
}
