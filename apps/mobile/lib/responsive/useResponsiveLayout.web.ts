import { useWindowDimensions } from "react-native";
import {
  getMainAreaWidth,
  getMainContentWidth,
  getResponsiveBreakpoint,
} from "./breakpoints";
import type { ResponsiveLayout } from "./types";

export function useResponsiveLayout(): ResponsiveLayout {
  const { width } = useWindowDimensions();
  const breakpoint = getResponsiveBreakpoint(width);
  const isTablet = breakpoint !== "sm";
  const isDesktop = breakpoint === "lg";
  const showSidebar = isTablet;
  return {
    breakpoint,
    isTablet,
    isDesktop,
    showSidebar,
    windowWidth: width,
    mainWidth: getMainAreaWidth(width, showSidebar),
    contentWidth: getMainContentWidth(width, showSidebar),
  };
}
