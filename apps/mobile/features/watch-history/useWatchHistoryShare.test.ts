import { buildWatchHistoryShareUrl } from "@mobile/features/watch-history/useWatchHistoryShare";

describe("buildWatchHistoryShareUrl", () => {
  it("Web の共有ページを指す URL を組み立てる", () => {
    expect(
      buildWatchHistoryShareUrl("tok-123", "https://web.example.com"),
    ).toBe("https://web.example.com/share/watch-history/tok-123");
  });

  it("末尾スラッシュの重複を避け、トークンはエンコードする", () => {
    expect(buildWatchHistoryShareUrl("a/b?c", "https://web.example.com/")).toBe(
      "https://web.example.com/share/watch-history/a%2Fb%3Fc",
    );
  });
});
