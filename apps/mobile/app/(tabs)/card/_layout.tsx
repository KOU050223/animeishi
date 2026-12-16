import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

export default function CardLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={{ headerLargeTitle: true }}>
      <Stack.Screen name="index" options={{ title: t("名刺") }} />
    </Stack>
  );
}
