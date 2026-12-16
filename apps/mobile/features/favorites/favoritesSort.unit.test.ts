import { describe, expect, it } from "vitest";
import {
  getFavoritesPosterGridLayout,
  sortFavorites,
} from "@mobile/features/favorites/favoritesSort";

const ITEMS = [
  {
    id: 1,
    title: "氷の城壁",
    seasonYear: 2026,
    seasonName: "2026-autumn",
    watchersCount: 1200,
  },
  {
    id: 2,
    title: "コードギアス",
    seasonYear: 2008,
    seasonName: "2008-spring",
    watchersCount: 50000,
  },
  {
    id: 3,
    title: "涼宮ハルヒの消失",
    seasonYear: 2010,
    seasonName: "2010-winter",
    watchersCount: null,
  },
];

describe("sortFavorites", () => {
  it("addedAt は元の並び順を保つ", () => {
    expect(sortFavorites(ITEMS, "addedAt").map((i) => i.id)).toEqual([1, 2, 3]);
  });

  it("title は日本語ロケール昇順で並べる", () => {
    expect(sortFavorites(ITEMS, "title").map((i) => i.id)).toEqual([2, 1, 3]);
  });

  it("seasonYear は放送時期の新しい順で並べる", () => {
    expect(sortFavorites(ITEMS, "seasonYear").map((i) => i.id)).toEqual([
      1, 3, 2,
    ]);
  });

  it("watchersCount は視聴者数の多い順で並べ、未設定を末尾に置く", () => {
    expect(sortFavorites(ITEMS, "watchersCount").map((i) => i.id)).toEqual([
      2, 1, 3,
    ]);
  });
});

describe("getFavoritesPosterGridLayout", () => {
  it("モバイル幅では 3 列のポスターグリッドになる", () => {
    const layout = getFavoritesPosterGridLayout(390);
    expect(layout.numColumns).toBe(3);
    expect(layout.cellWidth).toBeGreaterThan(100);
    expect(layout.posterHeight).toBeGreaterThan(layout.cellWidth);
  });

  it("PC 幅では 6 列になる", () => {
    expect(getFavoritesPosterGridLayout(1280).numColumns).toBe(6);
  });
});
