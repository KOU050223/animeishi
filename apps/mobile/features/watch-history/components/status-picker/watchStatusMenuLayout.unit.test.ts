import { describe, expect, it } from "vitest";
import {
  WATCH_STATUS_MENU_ESTIMATED_HEIGHT,
  watchStatusMenuLayout,
} from "./watchStatusMenuLayout";

const anchor = { x: 40, y: 100, width: 70, height: 24 };

describe("watchStatusMenuLayout", () => {
  it("下に収まるときはピルの直下に開く", () => {
    const layout = watchStatusMenuLayout({
      anchor,
      windowWidth: 400,
      windowHeight: 500,
    });

    expect(layout.top).toBe(128);
    expect(layout.maxHeight).toBe(WATCH_STATUS_MENU_ESTIMATED_HEIGHT);
    expect(layout.openBelow).toBe(true);
  });

  it("下に収まらず上に十分あるときはピルの上に開く", () => {
    const layout = watchStatusMenuLayout({
      anchor: { ...anchor, y: 430 },
      windowWidth: 400,
      windowHeight: 500,
    });

    expect(layout.top).toBe(430 - 4 - WATCH_STATUS_MENU_ESTIMATED_HEIGHT);
    expect(layout.maxHeight).toBe(WATCH_STATUS_MENU_ESTIMATED_HEIGHT);
    expect(layout.openBelow).toBe(false);
  });

  it("上下どちらにも収まらないときは広い側で高さを制限し画面内に収める", () => {
    const layout = watchStatusMenuLayout({
      anchor: { ...anchor, y: 200 },
      windowWidth: 400,
      windowHeight: 400,
    });

    expect(layout.openBelow).toBe(false);
    expect(layout.maxHeight).toBe(188);
    expect(layout.top).toBe(8);
    expect(layout.top + layout.maxHeight).toBeLessThanOrEqual(392);
  });

  it("表示領域が最小高さより低いときも画面内に収める", () => {
    const layout = watchStatusMenuLayout({
      anchor: { ...anchor, y: 40 },
      windowWidth: 400,
      windowHeight: 100,
    });

    expect(layout.maxHeight).toBe(84);
    expect(layout.top).toBe(8);
    expect(layout.top + layout.maxHeight).toBeLessThanOrEqual(92);
  });

  it("右端ではみ出すときは左位置を画面内に丸める", () => {
    const layout = watchStatusMenuLayout({
      anchor: { ...anchor, x: 390 },
      windowWidth: 400,
      windowHeight: 500,
    });

    expect(layout.left).toBe(172);
  });
});
