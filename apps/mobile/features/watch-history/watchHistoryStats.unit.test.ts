import { describe, expect, it } from "vitest";
import {
  computeWatchHistorySummary,
  matchesWorkSearchQuery,
} from "./watchHistoryStats";
import type { WatchHistoryItem } from "./useWatchHistory";

const makeItem = (
  overrides: Partial<WatchHistoryItem> = {},
): WatchHistoryItem => ({
  id: 1,
  userId: "u1",
  annictWorkId: 1,
  state: "WATCHED",
  updatedAt: "2026-06-15T10:00:00.000Z",
  title: "テストアニメ",
  titleKana: "てすとあにめ",
  titleEn: "Test Anime",
  seasonName: "2026-spring",
  seasonYear: 2026,
  imageUrl: null,
  resolvedImageUrl: null,
  imageSource: null,
  imageR2Key: null,
  watchersCount: 100,
  genres: ["ファンタジー"],
  hostedImageUrl: null,
  ...overrides,
});

describe("watchHistoryStats", () => {
  it("件数・完走率・ジャンル上位・今年の月別件数を集計する", () => {
    const items: WatchHistoryItem[] = [
      makeItem({
        annictWorkId: 1,
        state: "WATCHED",
        updatedAt: "2026-01-10T00:00:00.000Z",
        genres: ["ファンタジー", "日常"],
      }),
      makeItem({
        annictWorkId: 2,
        state: "WATCHED",
        updatedAt: "2026-06-10T00:00:00.000Z",
        genres: ["ファンタジー", "ラブコメ"],
      }),
      makeItem({
        annictWorkId: 3,
        state: "WATCHING",
        updatedAt: "2026-06-20T00:00:00.000Z",
        genres: ["ファンタジー"],
      }),
      makeItem({
        annictWorkId: 4,
        state: "STOP_WATCHING",
        updatedAt: "2025-11-10T00:00:00.000Z",
        genres: ["SF"],
      }),
      // 視聴予定は完走率・ジャンル・今年の視聴から除外する
      makeItem({
        annictWorkId: 5,
        state: "WANNA_WATCH",
        updatedAt: "2026-06-25T00:00:00.000Z",
        genres: ["ホラー"],
      }),
    ];

    const summary = computeWatchHistorySummary(
      items,
      new Date("2026-06-28T00:00:00.000Z"),
    );

    expect(summary.totalCount).toBe(5);
    expect(summary.statusCounts).toEqual({
      WATCHING: 1,
      WATCHED: 2,
      WANNA_WATCH: 1,
      ON_HOLD: 0,
      STOP_WATCHING: 1,
    });
    // 開始済み 4 作品のうち視聴済み 2 作品 = 50%
    expect(summary.completionRate).toBe(50);
    expect(summary.topGenres[0]).toEqual({
      genre: "ファンタジー",
      count: 3,
      percent: 75,
      barPercent: 100,
    });
    expect(summary.topGenres.map((g) => g.genre)).not.toContain("ホラー");
    expect(summary.currentYear).toBe(2026);
    expect(summary.currentMonth).toBe(6);
    expect(summary.yearlyTotal).toBe(3);
    expect(summary.monthlyCounts[0]).toBe(1); // 1月
    expect(summary.monthlyCounts[5]).toBe(2); // 6月
    expect(summary.monthlyCounts[11]).toBe(0); // 12月
  });

  it("視聴履歴が空または視聴予定のみのとき完走率は null になる", () => {
    const empty = computeWatchHistorySummary([]);
    expect(empty.completionRate).toBeNull();
    expect(empty.topGenres).toEqual([]);
    expect(empty.yearlyTotal).toBe(0);

    const plannedOnly = computeWatchHistorySummary([
      makeItem({ state: "WANNA_WATCH" }),
    ]);
    expect(plannedOnly.completionRate).toBeNull();
  });

  it("タイトル・よみがな・英語名の部分一致で検索できる", () => {
    const item = makeItem({
      title: "葬送のフリーレン",
      titleKana: "そうそうのふりーれん",
      titleEn: "Frieren: Beyond Journey's End",
    });
    expect(matchesWorkSearchQuery(item, "")).toBe(true);
    expect(matchesWorkSearchQuery(item, "フリーレン")).toBe(true);
    expect(matchesWorkSearchQuery(item, "そうそう")).toBe(true);
    expect(matchesWorkSearchQuery(item, "frieren")).toBe(true);
    expect(matchesWorkSearchQuery(item, "コードギアス")).toBe(false);
  });
});
