import type { ResponsiveBreakpoint } from "./breakpoints";

export interface ResponsiveLayout {
  breakpoint: ResponsiveBreakpoint;
  /** Web の 768px 以上（md / lg） */
  isTablet: boolean;
  /** Web の 1024px 以上（lg） */
  isDesktop: boolean;
  /** Web の 768px 以上で左サイドバーを表示し、下タブバーを隠す */
  showSidebar: boolean;
  windowWidth: number;
  /** サイドバーを除いたメイン領域の幅 */
  mainWidth: number;
  /** 左右パディングと最大幅（976px）を適用した本文コンテンツ幅 */
  contentWidth: number;
}
