import { describe, expect, it } from "vitest";
import { rankTitleSearchWorks } from "./titleSearchRanking";

// 2026-12-14 (JST) は 2026-autumn
const NOW = new Date("2026-12-14T03:00:00Z");

function work(
  id: number,
  overrides: Partial<{
    title: string;
    titleKana: string | null;
    titleEn: string | null;
    seasonName: string | null;
  }> = {},
) {
  return {
    id,
    annictWorkId: id,
    title: `作品${id}`,
    titleKana: null,
    titleEn: null,
    seasonName: "2020-spring",
    ...overrides,
  };
}

const ids = (works: { id: number }[]) => works.map((w) => w.id);

describe("rankTitleSearchWorks", () => {
  it("完全一致・今期放送中のどちらでもない作品は受け取った順のまま返す", () => {
    const works = [work(1), work(2), work(3)];
    expect(ids(rankTitleSearchWorks(works, "作品", NOW))).toEqual([1, 2, 3]);
  });

  it("タイトルが検索語と完全一致する作品を先頭に出す", () => {
    const works = [
      work(1, { title: "進撃の巨人 Season 2" }),
      work(2, { title: "進撃の巨人" }),
    ];
    expect(ids(rankTitleSearchWorks(works, "進撃の巨人", NOW))).toEqual([2, 1]);
  });

  it("かな・全角半角・大小文字の違いをそろえて完全一致とみなす", () => {
    const works = [
      work(1, { title: "けいおん!!" }),
      work(2, { title: "けいおん!" }),
      work(3, { title: "ＫＩＤ", titleEn: null }),
    ];
    expect(ids(rankTitleSearchWorks(works, "ケイオン！", NOW))).toEqual([
      2, 1, 3,
    ]);
    expect(ids(rankTitleSearchWorks(works, "kid", NOW))).toEqual([3, 1, 2]);
  });

  it("titleKana か titleEn が完全一致する作品も先頭に出す", () => {
    const works = [
      work(1, { title: "別の作品" }),
      work(2, { title: "銀魂", titleKana: "ぎんたま" }),
      work(3, { title: "鋼の錬金術師", titleEn: "Fullmetal Alchemist" }),
    ];
    expect(ids(rankTitleSearchWorks(works, "ギンタマ", NOW))).toEqual([
      2, 1, 3,
    ]);
    expect(
      ids(rankTitleSearchWorks(works, "fullmetal alchemist", NOW)),
    ).toEqual([3, 1, 2]);
  });

  it("今期放送中の作品を完全一致の次に出す", () => {
    const works = [
      work(1, { title: "ワンピース 劇場版" }),
      work(2, { title: "ワンピース 新章", seasonName: "2026-autumn" }),
      work(3, { title: "ワンピース" }),
    ];
    expect(ids(rankTitleSearchWorks(works, "ワンピース", NOW))).toEqual([
      3, 2, 1,
    ]);
  });

  it("今期は日本時間で決める（UTC では前の季節でも JST で冬なら冬を今期とする）", () => {
    const works = [
      work(1, { seasonName: "2026-autumn" }),
      work(2, { seasonName: "2027-winter" }),
    ];
    const newYearJst = new Date("2026-12-31T15:00:00Z");
    expect(ids(rankTitleSearchWorks(works, "作品", newYearJst))).toEqual([
      2, 1,
    ]);
  });

  it("同じ順位の中では受け取った順（視聴者数順）を崩さない", () => {
    const works = [
      work(1),
      work(2, { seasonName: "2026-autumn" }),
      work(3, { title: "作品" }),
      work(4),
      work(5, { seasonName: "2026-autumn" }),
      work(6, { title: "さくひん" }),
    ];
    expect(ids(rankTitleSearchWorks(works, "作品", NOW))).toEqual([
      3, 2, 5, 1, 4, 6,
    ]);
  });

  it("別名で一致した作品は完全一致と同じく先頭に出し、その中では受け取った順を保つ", () => {
    const works = [
      work(1, { seasonName: "2026-autumn" }),
      work(2),
      work(3, { title: "ダンまち" }),
    ];
    expect(
      ids(rankTitleSearchWorks(works, "ダンまち", NOW, new Set([2]))),
    ).toEqual([2, 3, 1]);
  });
});
