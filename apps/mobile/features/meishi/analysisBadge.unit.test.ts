import { describe, expect, it } from "vitest";
import { analysisBadgeLines, toMeishiAnalysis } from "./analysisBadge";

const analysis = {
  epithet: "作画オタク",
  recommendedGenres: ["SF", "ファンタジー"],
};

describe("analysisBadgeLines", () => {
  it("分析をしていなければ未分析を返す", () => {
    expect(analysisBadgeLines("epithetAndGenres", null)).toEqual({
      kind: "unanalyzed",
    });
    expect(analysisBadgeLines("epithetAndGenres", undefined)).toEqual({
      kind: "unanalyzed",
    });
  });

  it("称号とジャンルを 2 行で出す", () => {
    expect(analysisBadgeLines("epithetAndGenres", analysis)).toEqual({
      kind: "lines",
      primary: "作画オタク",
      secondary: "SF / ファンタジー",
    });
  });

  it("称号だけ・ジャンルだけを選べる", () => {
    expect(analysisBadgeLines("epithet", analysis)).toEqual({
      kind: "lines",
      primary: "作画オタク",
      secondary: null,
    });
    expect(analysisBadgeLines("genres", analysis)).toEqual({
      kind: "lines",
      primary: "SF / ファンタジー",
      secondary: null,
    });
  });

  it("称号の無い古い結果ではジャンルを代わりに出す", () => {
    const old = { epithet: null, recommendedGenres: ["SF"] };
    expect(analysisBadgeLines("epithetAndGenres", old)).toEqual({
      kind: "lines",
      primary: "SF",
      secondary: null,
    });
    expect(analysisBadgeLines("epithet", old)).toEqual({
      kind: "lines",
      primary: "SF",
      secondary: null,
    });
  });

  it("称号もジャンルも無ければ未分析と同じ扱いにする", () => {
    expect(
      analysisBadgeLines("genres", { epithet: null, recommendedGenres: [] }),
    ).toEqual({ kind: "unanalyzed" });
  });
});

describe("toMeishiAnalysis", () => {
  it("未取得と未分析を区別して、名刺に要る項目だけを残す", () => {
    expect(toMeishiAnalysis(undefined)).toBeUndefined();
    expect(toMeishiAnalysis(null)).toBeNull();
    expect(
      toMeishiAnalysis({ ...analysis, summary: "長い説明" } as typeof analysis),
    ).toEqual(analysis);
  });
});
