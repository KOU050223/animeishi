import { Stack } from "expo-router";
import { useStackHeaderOptions } from "@mobile/lib/theme/stackHeaderOptions";
import { useThemeColors } from "@mobile/lib/theme";
import { useResponsiveLayout } from "@mobile/lib/responsive";

export default function HomeLayout() {
  const colors = useThemeColors();
  const headerOptions = useStackHeaderOptions();
  const { showSidebar } = useResponsiveLayout();

  return (
    <Stack
      screenOptions={{
        ...headerOptions,
        headerShown: !showSidebar,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "ホーム", headerLargeTitle: true }}
      />
    </Stack>
  );
}
