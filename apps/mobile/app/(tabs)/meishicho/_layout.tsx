import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { useResponsiveLayout } from "@mobile/lib/responsive";

export default function MeishichoLayout() {
  const { t } = useTranslation();
  const { showSidebar } = useResponsiveLayout();
  return (
    <Stack
      screenOptions={{ headerLargeTitle: true, headerShown: !showSidebar }}
    >
      <Stack.Screen name="index" options={{ title: t("名刺帳") }} />
    </Stack>
  );
}
