export const BREAKPOINT_MD = 768;
export const BREAKPOINT_LG = 1024;

/** Pen の 1280px モック（RAGV5）に揃えたサイドバー幅 */
export const PC_SIDEBAR_WIDTH = 240;

/** Pen の 1280px モック（$space-8）に揃えた本文の左右パディング */
export const PC_MAIN_PADDING = 32;

/** タブレット（md）時の本文の左右パディング */
export const TABLET_MAIN_PADDING = 24;

/**
 * Pen の 1280px モックから算出した本文の内側最大幅:
 * 1280 - 240 (sidebar) - 32 * 2 (padding) = 976
 */
export const PC_CONTENT_MAX_WIDTH = 976;

/** パディング込みの最大幅（1280 - 240 = 1040） */
export const PC_CONTAINER_MAX_WIDTH =
  PC_CONTENT_MAX_WIDTH + PC_MAIN_PADDING * 2;

export type ResponsiveBreakpoint = "sm" | "md" | "lg";

export function getResponsiveBreakpoint(width: number): ResponsiveBreakpoint {
  if (width >= BREAKPOINT_LG) return "lg";
  if (width >= BREAKPOINT_MD) return "md";
  return "sm";
}

export function getMainAreaWidth(
  windowWidth: number,
  showSidebar: boolean,
): number {
  if (!showSidebar) return Math.max(windowWidth, 0);
  return Math.max(windowWidth - PC_SIDEBAR_WIDTH, 0);
}

export function getMainPadding(breakpoint: ResponsiveBreakpoint): number {
  if (breakpoint === "lg") return PC_MAIN_PADDING;
  if (breakpoint === "md") return TABLET_MAIN_PADDING;
  return 16;
}

export function getMainContentWidth(
  windowWidth: number,
  showSidebar: boolean,
): number {
  const breakpoint = getResponsiveBreakpoint(windowWidth);
  const mainWidth = getMainAreaWidth(windowWidth, showSidebar);
  const padding = getMainPadding(breakpoint);
  const inner = Math.max(mainWidth - padding * 2, 0);
  if (!showSidebar) return inner;
  return Math.min(inner, PC_CONTENT_MAX_WIDTH);
}

/**
 * ライブラリのアニメ・推しポスターグリッドの列数。
 * 1280px（内側 976px）で 6 列、lg 狭め（1024px 付近）で 5 列、md（900px 付近）で 4 列。
 */
export function getPosterGridColumns(
  breakpoint: ResponsiveBreakpoint,
  contentWidth: number,
): number {
  if (breakpoint === "sm") return 3;
  if (breakpoint === "md") {
    return contentWidth >= 520 ? 4 : 3;
  }
  if (contentWidth >= 880) return 6;
  if (contentWidth >= 700) return 5;
  return 4;
}

/**
 * ひろば「みつける」のカードグリッド列数。
 * 1280px（内側 976px）で 3 列、タブレット/狭め PC（900px・1024px 付近）で 2 列、スマホで 1 列。
 */
export function getDiscoverGridColumns(
  breakpoint: ResponsiveBreakpoint,
  contentWidth: number,
): number {
  if (breakpoint === "sm") return 1;
  if (breakpoint === "md") return contentWidth >= 520 ? 2 : 1;
  return contentWidth >= 820 ? 3 : 2;
}
