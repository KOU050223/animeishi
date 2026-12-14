import { describe, expect, it } from "vitest";
import {
  buildSeasonBestShareUrl,
  initialSeasonBestSelection,
  toggleSeasonBestSelection,
} from "./selection";

const works = [1, 2, 3, 4].map((annictWorkId) => ({ annictWorkId }));

describe("initialSeasonBestSelection", () => {
  it("保存済みの選択を優先する", () => {
    expect(
      initialSeasonBestSelection({
        works,
        suggestedAnnictWorkIds: [1, 2, 3],
        saved: { annictWorkIds: [4, 2] },
      }),
    ).toEqual([4, 2]);
  });

  it("未保存なら評価から出した候補を使う", () => {
    expect(
      initialSeasonBestSelection({
        works,
        suggestedAnnictWorkIds: [3, 1],
        saved: null,
      }),
    ).toEqual([3, 1]);
  });

  it("視聴状態が変わって選べなくなった作品は外す", () => {
    expect(
      initialSeasonBestSelection({
        works,
        suggestedAnnictWorkIds: [],
        saved: { annictWorkIds: [9, 1] },
      }),
    ).toEqual([1]);
  });
});

describe("toggleSeasonBestSelection", () => {
  it("未選択の作品は次の順位に足す", () => {
    expect(toggleSeasonBestSelection([3], 1)).toEqual([3, 1]);
  });

  it("選択済みの作品は外して順位を詰める", () => {
    expect(toggleSeasonBestSelection([3, 1, 2], 1)).toEqual([3, 2]);
  });

  it("3 本選んでいたら追加しない", () => {
    expect(toggleSeasonBestSelection([1, 2, 3], 4)).toEqual([1, 2, 3]);
  });
});

describe("buildSeasonBestShareUrl", () => {
  it("Web ドメインの共有パスを組み立てる", () => {
    expect(buildSeasonBestShareUrl("tok/1", "https://example.com/")).toBe(
      "https://example.com/share/season-bests/tok%2F1",
    );
  });
});
