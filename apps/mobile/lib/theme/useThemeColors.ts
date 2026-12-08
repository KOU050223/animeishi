import { useColorScheme } from "react-native";
import { colors } from "./colors";
import type { ThemeColors } from "./colors";

export function useThemeColors(): ThemeColors {
  const colorScheme = useColorScheme();
  return colors[colorScheme === "dark" ? "dark" : "light"];
}
