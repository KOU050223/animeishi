import { useWindowDimensions } from "react-native";
import type { ResponsiveLayout } from "./types";

export function useResponsiveLayout(): ResponsiveLayout {
  const { width } = useWindowDimensions();
  return {
    breakpoint: "sm",
    isTablet: false,
    isDesktop: false,
    showSidebar: false,
    windowWidth: width,
    mainWidth: width,
    contentWidth: Math.max(width - 32, 0),
  };
}
