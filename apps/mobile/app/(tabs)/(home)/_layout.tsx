import { Stack } from "expo-router";
import { useStackHeaderOptions } from "@/lib/theme/stackHeaderOptions";
import { useThemeColors } from "@/lib/theme";

export default function HomeLayout() {
  const colors = useThemeColors();
  const headerOptions = useStackHeaderOptions();

  return (
    <Stack
      screenOptions={{
        ...headerOptions,
        contentStyle: { backgroundColor: colors.backgroundMuted },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "ホーム", headerLargeTitle: true }}
      />
    </Stack>
  );
}
