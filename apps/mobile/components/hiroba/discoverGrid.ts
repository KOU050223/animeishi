import {
  getDiscoverGridColumns,
  useResponsiveLayout,
} from "@mobile/lib/responsive";

export interface DiscoverGridLayout {
  showSidebar: boolean;
  isGrid: boolean;
  numColumns: number;
  contentWidth: number;
  columnWidth: number | undefined;
  gap: number;
}

export function useDiscoverGridLayout(): DiscoverGridLayout {
  const { showSidebar, isDesktop, breakpoint, contentWidth } =
    useResponsiveLayout();
  if (!showSidebar) {
    return {
      showSidebar: false,
      isGrid: false,
      numColumns: 1,
      contentWidth: 0,
      columnWidth: undefined,
      gap: 12,
    };
  }
  const numColumns = getDiscoverGridColumns(breakpoint, contentWidth);
  const gap = isDesktop ? 20 : 16;
  const isGrid = numColumns > 1;
  const columnWidth = isGrid
    ? Math.floor((contentWidth - gap * (numColumns - 1)) / numColumns)
    : contentWidth;
  return {
    showSidebar: true,
    isGrid,
    numColumns,
    contentWidth,
    columnWidth,
    gap,
  };
}
