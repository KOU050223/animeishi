export const WATCH_STATUS_MENU_WIDTH = 220;
export const WATCH_STATUS_MENU_ESTIMATED_HEIGHT = 246;
const MENU_GAP = 4;
const SCREEN_PADDING = 8;
const MIN_MENU_HEIGHT = 96;

export type WatchStatusMenuAnchor = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * ピル直下を優先しつつ、 viewport に収まらないときは広い側へ寄せて
 * スクロール可能な高さに制限したメニューの位置を返す。
 */
export function watchStatusMenuLayout({
  anchor,
  windowWidth,
  windowHeight,
}: {
  anchor: WatchStatusMenuAnchor;
  windowWidth: number;
  windowHeight: number;
}) {
  const left = Math.max(
    SCREEN_PADDING,
    Math.min(anchor.x, windowWidth - WATCH_STATUS_MENU_WIDTH - SCREEN_PADDING),
  );
  const belowTop = anchor.y + anchor.height + MENU_GAP;
  const belowSpace = windowHeight - belowTop - SCREEN_PADDING;
  const aboveSpace = anchor.y - MENU_GAP - SCREEN_PADDING;
  const openBelow =
    belowSpace >= WATCH_STATUS_MENU_ESTIMATED_HEIGHT ||
    belowSpace >= aboveSpace;
  const availableSpace = Math.max(0, openBelow ? belowSpace : aboveSpace);
  const viewportLimit = Math.max(
    MIN_MENU_HEIGHT,
    windowHeight - SCREEN_PADDING * 2,
  );
  const maxHeight = Math.max(
    Math.min(MIN_MENU_HEIGHT, viewportLimit),
    Math.min(WATCH_STATUS_MENU_ESTIMATED_HEIGHT, availableSpace),
  );
  const unclampedTop = openBelow ? belowTop : anchor.y - MENU_GAP - maxHeight;
  const maxTop = windowHeight - maxHeight - SCREEN_PADDING;
  const top = Math.max(SCREEN_PADDING, Math.min(unclampedTop, maxTop));
  return { left, top, maxHeight, openBelow };
}
