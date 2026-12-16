import { describe, expect, it } from "vitest";
import {
  BREAKPOINT_LG,
  BREAKPOINT_MD,
  PC_CONTENT_MAX_WIDTH,
  PC_SIDEBAR_WIDTH,
  getMainAreaWidth,
  getMainContentWidth,
  getMainPadding,
  getPosterGridColumns,
  getDiscoverGridColumns,
  getResponsiveBreakpoint,
} from "./breakpoints";

describe("responsive breakpoints", () => {
  it("768px 以上を md、1024px 以上を lg、それ未満を sm として判定する", () => {
    expect(getResponsiveBreakpoint(390)).toBe("sm");
    expect(getResponsiveBreakpoint(BREAKPOINT_MD - 1)).toBe("sm");
    expect(getResponsiveBreakpoint(BREAKPOINT_MD)).toBe("md");
    expect(getResponsiveBreakpoint(900)).toBe("md");
    expect(getResponsiveBreakpoint(BREAKPOINT_LG - 1)).toBe("md");
    expect(getResponsiveBreakpoint(BREAKPOINT_LG)).toBe("lg");
    expect(getResponsiveBreakpoint(1280)).toBe("lg");
    expect(getResponsiveBreakpoint(1920)).toBe("lg");
  });

  it("1280px 幅（サイドバーあり）の本文内側幅は Pen モックと一致する 976px になる", () => {
    expect(getMainAreaWidth(1280, true)).toBe(1280 - PC_SIDEBAR_WIDTH);
    expect(getMainContentWidth(1280, true)).toBe(PC_CONTENT_MAX_WIDTH);
    expect(getMainContentWidth(1280, true)).toBe(976);
  });

  it("1280px を超える広い画面でも本文内側幅は最大 976px に収まる", () => {
    expect(getMainContentWidth(1600, true)).toBe(PC_CONTENT_MAX_WIDTH);
    expect(getMainContentWidth(2560, true)).toBe(PC_CONTENT_MAX_WIDTH);
  });

  it("タブレット幅（900px）ではサイドバーとパディングを引いた幅を返す", () => {
    expect(getMainPadding("md")).toBe(24);
    expect(getMainContentWidth(900, true)).toBe(900 - 240 - 48);
  });

  it("ポスターグリッド列数は 1280px で 6 列、1024px 付近で 5 列、900px で 4 列、スマホで 3 列になる", () => {
    expect(getPosterGridColumns("lg", getMainContentWidth(1280, true))).toBe(6);
    expect(getPosterGridColumns("lg", getMainContentWidth(1024, true))).toBe(5);
    expect(getPosterGridColumns("md", getMainContentWidth(900, true))).toBe(4);
    expect(getPosterGridColumns("sm", getMainContentWidth(390, false))).toBe(3);
  });

  it("ひろばグリッド列数は 1280px で 3 列、1024px/900px で 2 列、スマホで 1 列になる", () => {
    expect(getDiscoverGridColumns("lg", getMainContentWidth(1280, true))).toBe(
      3,
    );
    expect(getDiscoverGridColumns("lg", getMainContentWidth(1024, true))).toBe(
      2,
    );
    expect(getDiscoverGridColumns("md", getMainContentWidth(900, true))).toBe(
      2,
    );
    expect(getDiscoverGridColumns("sm", getMainContentWidth(390, false))).toBe(
      1,
    );
  });
});
