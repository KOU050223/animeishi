import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { useResponsiveLayout } from "@mobile/lib/responsive";

export default function CardLayout() {
  const { t } = useTranslation();
  const { showSidebar } = useResponsiveLayout();
  return (
    <Stack
      screenOptions={{ headerLargeTitle: true, headerShown: !showSidebar }}
    >
      <Stack.Screen name="index" options={{ title: t("マイページ") }} />
    </Stack>
  );
}
