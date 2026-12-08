import { describe, expect, it } from "vitest";
import {
  matchDanimeWorkEpisodes,
  normalizeEpisodeTitle,
  parseDanimeEpisodeNumber,
  type DanimeAnnictEpisode,
  type DanimeEpisodeInput,
} from "./episodeMatch";

function annictEp(
  i: number,
  opts?: Partial<DanimeAnnictEpisode>,
): DanimeAnnictEpisode {
  return {
    annictEpisodeId: 9000 + i,
    nodeId: `EpNode${i}`,
    number: i,
    numberText: `第${i}話`,
    sortNumber: i * 10,
    title: `タイトル${i}`,
    ...opts,
  };
}

function annictEps(
  n: number,
  opts?: (i: number) => Partial<DanimeAnnictEpisode>,
): DanimeAnnictEpisode[] {
  return Array.from({ length: n }, (_, k) => annictEp(k + 1, opts?.(k + 1)));
}

function danimeEp(
  partId: string,
  label: string,
  subtitle = "",
): DanimeEpisodeInput {
  return { partId, label, subtitle };
}

describe("parseDanimeEpisodeNumber", () => {
  it.each([
    ["第1話", 1],
    ["第12話", 12],
    ["#3", 3],
    ["第十二話", 12],
    ["1日目", 1],
    ["第４話", 4],
  ])("%s → %s", (label, expected) => {
    expect(parseDanimeEpisodeNumber(label).number).toBe(expected);
  });

  it("数字を複数含む表記（合併話）は merged=true で候補にしない", () => {
    expect(parseDanimeEpisodeNumber("第1話～第4話")).toEqual({
      number: null,
      merged: true,
    });
    expect(parseDanimeEpisodeNumber("第1話・第2話").merged).toBe(true);
  });

  it("数字の無い表記は merged=false の null", () => {
    expect(parseDanimeEpisodeNumber("最終話")).toEqual({
      number: null,
      merged: false,
    });
    expect(parseDanimeEpisodeNumber("本編").number).toBeNull();
  });
});

describe("normalizeEpisodeTitle", () => {
  it("記号・空白・大小文字差を潰す", () => {
    expect(normalizeEpisodeTitle("Ｆｉｒｓｔ　Ｓｔｅｐ！")).toBe("firststep");
    expect(normalizeEpisodeTitle("嵐・の・前")).toBe("嵐の前");
  });
});

describe("matchDanimeWorkEpisodes", () => {
  it("A・B・C が同じ話を指す通常ケースは確定する", () => {
    const annict = annictEps(3, (i) => ({ title: `サブ${i}` }));
    const res = matchDanimeWorkEpisodes(
      [
        danimeEp("00001001", "第1話", "サブ1"),
        danimeEp("00001002", "第2話", "サブ2"),
      ],
      annict,
    );
    expect(res.matched).toEqual([
      {
        partId: "00001001",
        annictEpisodeId: annict[0]!.annictEpisodeId,
        episodeNodeId: annict[0]!.nodeId,
      },
      {
        partId: "00001002",
        annictEpisodeId: annict[1]!.annictEpisodeId,
        episodeNodeId: annict[1]!.nodeId,
      },
    ]);
    expect(res.unresolved).toEqual([]);
  });

  it("2 方式以上の一致があれば確定する（A が外れても B+C で確定）", () => {
    const annict = annictEps(12, (i) => ({
      title: i === 12 ? "最終回" : null,
    }));
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00002002", "第12話", "最終回")],
      annict,
    );
    expect(res.matched).toHaveLength(1);
    expect(res.matched[0]!.annictEpisodeId).toBe(annict[11]!.annictEpisodeId);
  });

  it("1 方式だけの根拠は確定しない（no_evidence）", () => {
    const annict = annictEps(3);
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00001002", "本編", "")],
      annict,
    );
    expect(res.matched).toEqual([]);
    expect(res.unresolved).toEqual([
      { partId: "00001002", reason: "no_evidence" },
    ]);
  });

  it("方式間が食い違う話は確定しない（disagreement）", () => {
    const annict = annictEps(5, (i) => ({
      title: i === 4 ? "特別編" : `話${i}`,
    }));
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00005005", "第2話", "特別編")],
      annict,
    );
    expect(res.matched).toEqual([]);
    expect(res.unresolved).toEqual([
      { partId: "00005005", reason: "disagreement" },
    ]);
  });

  it("合併話は単一話に確定しない（merged）", () => {
    const annict = annictEps(4);
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00006001", "第1話～第4話", "まとめ")],
      annict,
    );
    expect(res.matched).toEqual([]);
    expect(res.unresolved).toEqual([{ partId: "00006001", reason: "merged" }]);
  });

  it("合併話が位置とサブタイトルで通常話に一致しても確定しない", () => {
    const annict = [annictEp(1, { title: "まとめ" })];
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00006001", "第1話～第4話", "まとめ")],
      annict,
    );
    expect(res.matched).toEqual([]);
    expect(res.unresolved).toEqual([{ partId: "00006001", reason: "merged" }]);
  });

  it("Annict にも合併話として存在する場合は A+C で確定できる", () => {
    const annict = [
      annictEp(1, {
        number: null,
        numberText: "第1話～第4話",
        title: "まとめ",
      }),
    ];
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00006001", "第1話～第4話", "まとめ")],
      annict,
    );
    expect(res.matched).toHaveLength(1);
    expect(res.matched[0]!.annictEpisodeId).toBe(annict[0]!.annictEpisodeId);
  });

  it("追加話（dアニメにだけある配信）は確定しない", () => {
    const annict = annictEps(12);
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00013013", "第13話", "存在しない回")],
      annict,
    );
    expect(res.matched).toEqual([]);
    expect(res.unresolved[0]!.reason).not.toBe("merged");
  });

  it("dアニメ側で切れたサブタイトルは前方一致で確定する", () => {
    const long =
      "とても長いサブタイトルで表示が切れてしまうケースの再現用テキスト";
    const annict = [
      annictEp(1, { title: `${long}の続きの部分` }),
      annictEp(2, { title: "別タイトル" }),
    ];
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00001001", "第1話", long)],
      annict,
    );
    expect(res.matched).toHaveLength(1);
    expect(res.matched[0]!.annictEpisodeId).toBe(annict[0]!.annictEpisodeId);
  });

  it("B の数字が複数話に一致する場合は ambiguous で確定しない", () => {
    const annict = [
      annictEp(1, { number: 1 }),
      annictEp(2, { number: 1, numberText: "第1話（再放送）" }),
      annictEp(3),
    ];
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00009099", "第1話", "")],
      annict,
    );
    expect(res.matched).toEqual([]);
    expect(res.unresolved).toEqual([
      { partId: "00009099", reason: "ambiguous" },
    ]);
  });

  it("同じ Annict 話に複数の dアニメ話が寄ったら後続は duplicate", () => {
    const annict = annictEps(1, () => ({ title: "同じ話" }));
    const res = matchDanimeWorkEpisodes(
      [
        danimeEp("00001001", "第1話", "同じ話"),
        danimeEp("00001002", "第1話", "同じ話"),
      ],
      annict,
    );
    expect(res.matched).toHaveLength(1);
    expect(res.unresolved).toEqual([
      { partId: "00001002", reason: "duplicate" },
    ]);
  });

  it("Annict 側に話一覧が無いときは no_annict_episodes", () => {
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00001001", "第1話", "サブ")],
      [],
    );
    expect(res.unresolved).toEqual([
      { partId: "00001001", reason: "no_annict_episodes" },
    ]);
  });

  it("漢数字の話数表記も B 方式で確定する", () => {
    const annict = annictEps(12);
    const res = matchDanimeWorkEpisodes(
      [danimeEp("00012012", "第十二話")],
      annict,
    );
    expect(res.matched[0]!.annictEpisodeId).toBe(annict[11]!.annictEpisodeId);
  });
});
