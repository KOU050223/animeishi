import { describe, expect, it, vi } from "vitest";
import type { AnnictSearcher } from "./match";
import { classifyWork, matchDanimeWorks } from "./match";
import type { DanimeAnnictWork } from "./types";

function work(
  partial: Partial<DanimeAnnictWork> & { annictId: number },
): DanimeAnnictWork {
  return {
    annictWorkId: partial.annictId,
    nodeId: `Work-${partial.annictId}`,
    title: partial.title ?? `作品${partial.annictId}`,
    titleKana: partial.titleKana ?? null,
    titleEn: partial.titleEn ?? null,
    seasonName: null,
    seasonYear: null,
    imageUrl: null,
    malAnimeId: null,
  };
}

const INPUT = {
  danimeWorkId: "25001",
  title: "鬼滅の刃 竈門炭治郎 立志編",
  targetState: "WATCHED" as const,
};

describe("classifyWork", () => {
  it("正規化完全一致が 1 件だけなら exact", () => {
    const result = classifyWork(INPUT, [
      work({ annictId: 1, title: "鬼滅の刃 竈門炭治郎 立志編" }),
      work({ annictId: 2, title: "鬼滅の刃 遊郭編" }),
    ]);
    expect(result.status).toBe("exact");
    expect(result.work?.annictWorkId).toBe(1);
    expect(result.candidates).toEqual([]);
  });

  it("完全一致が複数ある場合は candidates に落とす（誤確定を防ぐ）", () => {
    const result = classifyWork(INPUT, [
      work({ annictId: 1, title: "鬼滅の刃 竈門炭治郎 立志編" }),
      work({ annictId: 2, title: "鬼滅の刃　竈門炭治郎　立志編" }),
    ]);
    expect(result.status).toBe("candidates");
    expect(result.work).toBeNull();
    expect(result.candidates.map((c) => c.annictWorkId)).toEqual([1, 2]);
  });

  it("部分一致だけなら candidates（スコア降順）", () => {
    const result = classifyWork(INPUT, [
      work({ annictId: 1, title: "鬼滅の刃" }),
      work({ annictId: 2, title: "鬼滅の刃 竈門炭治郎 立志編 特別編集版" }),
      work({ annictId: 3, title: "呪術廻戦" }),
    ]);
    expect(result.status).toBe("candidates");
    expect(result.candidates[0]?.annictWorkId).toBe(1);
    expect(result.candidates.map((c) => c.annictWorkId)).toEqual([1, 2]);
  });

  it("劇場版の入力では劇場版エントリが TV 版より上位になる", () => {
    const result = classifyWork({ ...INPUT, title: "劇場版 SHIROBAKO" }, [
      work({ annictId: 1, title: "SHIROBAKO" }),
      work({ annictId: 2, title: "劇場版 SHIROBAKO" }),
    ]);
    expect(result.status).toBe("exact");
    expect(result.work?.annictWorkId).toBe(2);
  });

  it("登録済みの別シーズンは、入力が期数を明示しているとき候補から除外する", () => {
    const pool = [
      work({ annictId: 1, title: "響け！ユーフォニアム" }),
      work({ annictId: 2, title: "響け！ユーフォニアム2" }),
    ];
    const input = { ...INPUT, title: "響け！ユーフォニアム2" };
    const result = classifyWork(input, pool, {
      registeredWorkIds: new Set([1]),
    });
    expect(result.status).toBe("exact");
    expect(result.work?.annictWorkId).toBe(2);
  });

  it("登録済みでも候補側の期数が不明なら候補から除外しない", () => {
    const result = classifyWork(
      { ...INPUT, title: "響け！ユーフォニアム 2期" },
      [work({ annictId: 1, title: "響け！ユーフォニアム" })],
      { registeredWorkIds: new Set([1]) },
    );
    expect(result.status).toBe("candidates");
    expect(result.candidates[0]?.annictWorkId).toBe(1);
  });

  it("登録済みでも入力が期数を持たなければ除外しない", () => {
    const result = classifyWork(
      { ...INPUT, title: "響け！ユーフォニアム" },
      [
        work({ annictId: 1, title: "響け！ユーフォニアム" }),
        work({ annictId: 2, title: "響け！ユーフォニアム2" }),
      ],
      { registeredWorkIds: new Set([1]) },
    );
    expect(result.status).toBe("exact");
    expect(result.work?.annictWorkId).toBe(1);
  });

  it("検索語に期数がなくても、元入力の期数で exact 判定をガードする", () => {
    const result = classifyWork(
      { ...INPUT, title: "MFゴースト 2nd Season" },
      [work({ annictId: 1, title: "MFゴースト" })],
      { scoringTitle: "MFゴースト" },
    );
    expect(result.status).toBe("candidates");
    expect(result.work).toBeNull();
    expect(result.candidates[0]?.annictWorkId).toBe(1);
  });

  it("候補ゼロなら none", () => {
    const result = classifyWork(INPUT, [
      work({ annictId: 9, title: "呪術廻戦" }),
    ]);
    expect(result.status).toBe("none");
  });

  it("titleKana / titleEn もスコアリング対象にする", () => {
    const result = classifyWork({ ...INPUT, title: "kimetsu no yaiba" }, [
      work({ annictId: 1, title: "鬼滅の刃", titleEn: "Kimetsu no Yaiba" }),
    ]);
    expect(result.status).toBe("candidates");
  });
});

function mockSearcher(
  handler: (titles: string[]) => DanimeAnnictWork[],
  opts: { delayMs?: number; inflight?: { current: number; max: number } } = {},
): AnnictSearcher & ReturnType<typeof vi.fn> {
  return vi.fn(async (titles: string[]) => {
    if (opts.inflight) {
      opts.inflight.current++;
      opts.inflight.max = Math.max(opts.inflight.max, opts.inflight.current);
    }
    try {
      if (opts.delayMs) {
        await new Promise((r) => setTimeout(r, opts.delayMs));
      }
      return handler(titles);
    } finally {
      if (opts.inflight) opts.inflight.current--;
    }
  });
}

describe("matchDanimeWorks", () => {
  it("バッチ検索の結果を各入力へ帰属し、入力順を維持して返す", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "鬼滅の刃"
          ? [work({ annictId: 1, title: "鬼滅の刃" })]
          : t === "呪術廻戦"
            ? [work({ annictId: 2, title: "呪術廻戦" })]
            : [],
      ),
    );
    const items = [
      { danimeWorkId: "1", title: "鬼滅の刃", targetState: "WATCHED" as const },
      {
        danimeWorkId: "2",
        title: "呪術廻戦",
        targetState: "WATCHING" as const,
      },
      {
        danimeWorkId: "3",
        title: "存在しない作品",
        targetState: "WATCHED" as const,
      },
    ];

    const { results } = await matchDanimeWorks(searcher, items);
    expect(results).toHaveLength(3);
    expect(results[0]?.status).toBe("exact");
    expect(results[1]?.status).toBe("exact");
    expect(results[2]?.status).toBe("none");
    expect(searcher.mock.calls[0]?.[0]).toHaveLength(3);
  });

  it("union で取りこぼした作品は単発再検索で拾う", async () => {
    const searcher = mockSearcher((titles) =>
      titles.length === 1 && titles[0] === "レア作品"
        ? [work({ annictId: 7, title: "レア作品" })]
        : [],
    );
    const { results } = await matchDanimeWorks(searcher, [
      { danimeWorkId: "9", title: "レア作品", targetState: "WATCHED" },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(7);
  });

  it("元タイトルの再検索が無関係な候補しか返さない場合は単純化タイトルも試す", async () => {
    const searcher = mockSearcher((titles) => {
      if (titles.length !== 1) return [];
      if (titles[0] === "作品A (2024)") {
        return [work({ annictId: 8, title: "全く別の作品" })];
      }
      if (titles[0] === "作品A") {
        return [work({ annictId: 9, title: "作品A" })];
      }
      return [];
    });
    const { results } = await matchDanimeWorks(searcher, [
      { danimeWorkId: "5", title: "作品A (2024)", targetState: "WATCHED" },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(9);
  });

  it("同一 danimeWorkId の重複は潰して同じ結果を返す", async () => {
    const searcher = mockSearcher(() => [
      work({ annictId: 1, title: "鬼滅の刃" }),
    ]);
    const { results } = await matchDanimeWorks(searcher, [
      { danimeWorkId: "1", title: "鬼滅の刃", targetState: "WATCHED" },
      { danimeWorkId: "1", title: "鬼滅の刃", targetState: "WATCHED" },
    ]);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual(results[1]);
  });

  it("TVアニメ「X」形式のタイトルは冠を外して検索・照合する", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "てっぺんっ!!!"
          ? [work({ annictId: 1, title: "てっぺんっ!!!" })]
          : [],
      ),
    );
    const { results } = await matchDanimeWorks(searcher, [
      {
        danimeWorkId: "1",
        title: "TVアニメ「てっぺんっ!!!」",
        targetState: "WATCHED",
      },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(1);
    expect(results[0]?.title).toBe("TVアニメ「てっぺんっ!!!」");
    const sent = searcher.mock.calls.flatMap((c) => c[0]);
    expect(sent).not.toContain("TVアニメ");
    expect(sent).not.toContain("TVアニメ「てっぺんっ!!!」");
  });

  it("劇場版「X」形式は冠を残してアンラップする（劇場版エントリに届く）", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "劇場版 SHIROBAKO"
          ? [
              work({ annictId: 1, title: "SHIROBAKO" }),
              work({ annictId: 2, title: "劇場版 SHIROBAKO" }),
            ]
          : [],
      ),
    );
    const { results } = await matchDanimeWorks(searcher, [
      {
        danimeWorkId: "1",
        title: "劇場版「SHIROBAKO」",
        targetState: "WATCHED",
      },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(2);
  });

  it("一般名詞だけの退化タイトルは Annict を叩かず none にする", async () => {
    const searcher = mockSearcher(() => [
      work({ annictId: 1, title: "炬燵猫（TVアニメ）" }),
    ]);
    const { results } = await matchDanimeWorks(searcher, [
      { danimeWorkId: "1", title: "TVアニメ", targetState: "WATCHED" },
    ]);
    expect(results[0]?.status).toBe("none");
    expect(searcher).not.toHaveBeenCalled();
  });

  it("全角数字のタイトルは半角バリアントの検索で拾う", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "響け！ユーフォニアム3"
          ? [work({ annictId: 3, title: "響け！ユーフォニアム3" })]
          : [],
      ),
    );
    const { results } = await matchDanimeWorks(searcher, [
      {
        danimeWorkId: "1",
        title: "響け！ユーフォニアム３",
        targetState: "WATCHED",
      },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(3);
  });

  it("無印が先に候補に残っても全半角バリアントの再検索で本来の作品を拾う", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "響け！ユーフォニアム"
          ? [work({ annictId: 1, title: "響け！ユーフォニアム" })]
          : t === "響け！ユーフォニアム3"
            ? [work({ annictId: 3, title: "響け！ユーフォニアム3" })]
            : [],
      ),
    );
    const { results } = await matchDanimeWorks(searcher, [
      {
        danimeWorkId: "1",
        title: "響け！ユーフォニアム",
        targetState: "WATCHED",
      },
      {
        danimeWorkId: "2",
        title: "響け！ユーフォニアム３",
        targetState: "WATCHED",
      },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(1);
    expect(results[1]?.status).toBe("exact");
    expect(results[1]?.work?.annictWorkId).toBe(3);
  });

  it("単純化再検索で別シーズンが見つかっても自動確定しない", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "MFゴースト" ? [work({ annictId: 1, title: "MFゴースト" })] : [],
      ),
    );
    const { results } = await matchDanimeWorks(searcher, [
      {
        danimeWorkId: "1",
        title: "MFゴースト 2nd Season",
        targetState: "WATCHED",
      },
    ]);
    expect(results[0]?.status).toBe("candidates");
    expect(results[0]?.work).toBeNull();
    expect(results[0]?.candidates[0]?.annictWorkId).toBe(1);
  });

  it("映画冠の入力は劇場版表記の作品を冠バリアントの再検索で拾う", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "劇場版 すずめの戸締まり"
          ? [work({ annictId: 4, title: "劇場版 すずめの戸締まり" })]
          : [],
      ),
    );
    const { results } = await matchDanimeWorks(searcher, [
      {
        danimeWorkId: "1",
        title: "映画「すずめの戸締まり」",
        targetState: "WATCHED",
      },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(4);
  });

  it("第 1 パスの union 検索は複数チャンクを並列に実行する", async () => {
    const inflight = { current: 0, max: 0 };
    const searcher = mockSearcher(
      (titles) =>
        titles.map((t) => {
          const id = Number(t.replace("作品", ""));
          return work({ annictId: id, title: t });
        }),
      { delayMs: 15, inflight },
    );
    const items = Array.from({ length: 20 }, (_, i) => ({
      danimeWorkId: String(i),
      title: `作品${i}`,
      targetState: "WATCHED" as const,
    }));
    const { results, stats } = await matchDanimeWorks(searcher, items);
    expect(inflight.max).toBeGreaterThanOrEqual(2);
    expect(results.every((r) => r.status === "exact")).toBe(true);
    expect(stats.firstPassSearches).toBe(2);
  });

  it("第 2 パスの未解決タイトル再検索も並列に実行する", async () => {
    const inflight = { current: 0, max: 0 };
    const searcher = mockSearcher(() => [], { delayMs: 10, inflight });
    const items = Array.from({ length: 6 }, (_, i) => ({
      danimeWorkId: String(i),
      title: `ない作品${i}`,
      targetState: "WATCHED" as const,
    }));
    const { results, stats } = await matchDanimeWorks(searcher, items);
    expect(inflight.max).toBeGreaterThanOrEqual(2);
    expect(results.every((r) => r.status === "none")).toBe(true);
    expect(stats.secondPassSearches).toBeGreaterThan(0);
  });

  it("第 2 パスの検索回数は全体上限を超えない", async () => {
    const searcher = mockSearcher(() => []);
    const items = Array.from({ length: 60 }, (_, i) => ({
      danimeWorkId: String(i),
      title: `ない作品${i}`,
      targetState: "WATCHED" as const,
    }));
    const { stats } = await matchDanimeWorks(searcher, items);
    expect(stats.secondPassSearches).toBe(50);
    expect(stats.firstPassSearches).toBe(6);
    const singleTitleCalls = searcher.mock.calls.filter(
      (c) => c[0].length === 1,
    );
    expect(singleTitleCalls).toHaveLength(50);
  });

  it("先頭の未解決タイトルが遅くても、後続タスクに上限枠を先食いされない", async () => {
    const searcher = vi.fn(async (titles: string[]) => {
      if (titles.some((t) => t.startsWith("レア作品"))) {
        await new Promise((r) => setTimeout(r, 30));
      }
      if (titles.length === 1 && titles[0] === "レア作品") {
        return [work({ annictId: 7, title: "レア作品" })];
      }
      return [] as DanimeAnnictWork[];
    });
    const items = [
      {
        danimeWorkId: "0",
        title: "レア作品 (限定版)",
        targetState: "WATCHED" as const,
      },
      ...Array.from({ length: 59 }, (_, i) => ({
        danimeWorkId: String(i + 1),
        title: `ない作品${i}`,
        targetState: "WATCHED" as const,
      })),
    ];
    const { results, stats } = await matchDanimeWorks(searcher, items);
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(7);
    expect(stats.secondPassSearches).toBe(50);
  });

  it("大規模入力でもスコアリングの CPU 時間が頭打ちになる（issue #219）", async () => {
    let nextId = 0;
    const searcher = mockSearcher(() =>
      Array.from({ length: 50 }, () =>
        work({ annictId: nextId++, title: "似た名前の作品" }),
      ),
    );
    const items = Array.from({ length: 500 }, (_, i) => ({
      danimeWorkId: `w${i}`,
      title: `テスト作品その${i}`,
      targetState: "WATCHED" as const,
    }));
    const startedAt = process.cpuUsage();
    const { results } = await matchDanimeWorks(searcher, items);
    const cpu = process.cpuUsage(startedAt);
    const elapsedMs = (cpu.user + cpu.system) / 1_000;
    expect(results).toHaveLength(500);
    expect(elapsedMs).toBeLessThan(15_000);
  }, 60_000);

  it("searcher には検索段階（firstPass/secondPass）を渡す", async () => {
    const searcher = mockSearcher(() => []);
    await matchDanimeWorks(searcher, [
      { danimeWorkId: "1", title: "ない作品", targetState: "WATCHED" },
    ]);
    expect(searcher.mock.calls[0]?.[1]).toEqual({ phase: "firstPass" });
    const secondPassCalls = searcher.mock.calls.filter(
      (c) => c[1]?.phase === "secondPass",
    );
    expect(secondPassCalls.length).toBeGreaterThan(0);
    expect(secondPassCalls.every((c) => c[0].length === 1)).toBe(true);
  });

  it("検索回数・経過時間を stats で返す", async () => {
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "鬼滅の刃" ? [work({ annictId: 1, title: "鬼滅の刃" })] : [],
      ),
    );
    const { results, stats } = await matchDanimeWorks(searcher, [
      { danimeWorkId: "1", title: "鬼滅の刃", targetState: "WATCHED" },
      { danimeWorkId: "2", title: "ない作品", targetState: "WATCHED" },
    ]);
    expect(results[0]?.status).toBe("exact");
    expect(stats.firstPassSearches).toBe(1);
    expect(stats.secondPassSearches).toBeGreaterThan(0);
    expect(stats.elapsedMs).toBeGreaterThanOrEqual(0);
  });
});

describe("matchDanimeWorks: pending とローカル検索（issue #219）", () => {
  it("searcher が検索をスキップ（null）したチャンクの入力は pending になる", async () => {
    const searcher = vi.fn(async () => null);
    const { results, stats } = await matchDanimeWorks(searcher, [
      { danimeWorkId: "1", title: "作品A", targetState: "WATCHED" },
      { danimeWorkId: "2", title: "作品B", targetState: "WATCHED" },
    ]);
    expect(results.map((r) => r.status)).toEqual(["pending", "pending"]);
    expect(stats.pending).toBe(2);
    expect(searcher.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it("スキップされなかったチャンクは通常どおり照合し、スキップ分だけ pending にする", async () => {
    const searcher = vi.fn(async (titles: string[]) =>
      titles.some((t) => t.includes("保留"))
        ? null
        : titles.map((t, i) => work({ annictId: i + 1, title: t })),
    );
    const items = [
      ...Array.from({ length: 10 }, (_, i) => ({
        danimeWorkId: String(i),
        title: `確定作品${i}`,
        targetState: "WATCHED" as const,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        danimeWorkId: String(i + 10),
        title: `保留作品${i}`,
        targetState: "WATCHED" as const,
      })),
    ];
    const { results, stats } = await matchDanimeWorks(searcher, items);
    expect(results.slice(0, 10).every((r) => r.status === "exact")).toBe(true);
    expect(results.slice(10).every((r) => r.status === "pending")).toBe(true);
    expect(stats.pending).toBe(10);
  });

  it("スキップされた入力は他チャンクの候補と一致しても exact にしない", async () => {
    const searcher = vi.fn(async (titles: string[]) =>
      titles.some((t) => t.includes("保留"))
        ? null
        : [
            ...titles.map((t, i) => work({ annictId: i + 1, title: t })),
            work({ annictId: 99, title: "保留作品" }),
          ],
    );
    const items = [
      ...Array.from({ length: 10 }, (_, i) => ({
        danimeWorkId: String(i),
        title: `確定作品${i}`,
        targetState: "WATCHED" as const,
      })),
      {
        danimeWorkId: "10",
        title: "保留作品",
        targetState: "WATCHED" as const,
      },
    ];
    const { results } = await matchDanimeWorks(searcher, items);
    expect(results[10]?.status).toBe("pending");
  });

  it("再検索回数の上限に達して残った未解決入力は pending になる", async () => {
    const searcher = mockSearcher(() => []);
    const items = Array.from({ length: 60 }, (_, i) => ({
      danimeWorkId: String(i),
      title: `ない作品${i}`,
      targetState: "WATCHED" as const,
    }));
    const { results, stats } = await matchDanimeWorks(searcher, items);
    expect(stats.secondPassSearches).toBe(50);
    expect(results.some((r) => r.status === "pending")).toBe(true);
    expect(stats.pending).toBe(
      results.filter((r) => r.status === "pending").length,
    );
  });

  it("localSearch で exact に確定したタイトルは Annict searcher に送らない", async () => {
    const localSearch = vi.fn(async (titles: string[]) =>
      titles.flatMap((t) =>
        t === "鬼滅の刃" ? [work({ annictId: 1, title: "鬼滅の刃" })] : [],
      ),
    );
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "呪術廻戦" ? [work({ annictId: 2, title: "呪術廻戦" })] : [],
      ),
    );
    const { results, stats } = await matchDanimeWorks(
      searcher,
      [
        { danimeWorkId: "1", title: "鬼滅の刃", targetState: "WATCHED" },
        { danimeWorkId: "2", title: "呪術廻戦", targetState: "WATCHED" },
      ],
      undefined,
      { localSearch },
    );
    expect(results[0]?.status).toBe("exact");
    expect(results[0]?.work?.annictWorkId).toBe(1);
    if (results[0]?.status === "exact") {
      expect(results[0].source).toBe("local");
    }
    expect(results[1]?.status).toBe("exact");
    if (results[1]?.status === "exact") {
      expect(results[1].source).toBe("remote");
    }
    const sentToAnnict = searcher.mock.calls.flatMap((c) => c[0]);
    expect(sentToAnnict).not.toContain("鬼滅の刃");
    expect(stats.localPassSearches).toBe(1);
  });

  it("localSearch が宣言した maxBatchSize ごとに分割して照合する", async () => {
    const receivedBatchSizes: number[] = [];
    const localSearch: AnnictSearcher = Object.assign(
      vi.fn(async (titles: string[]) => {
        receivedBatchSizes.push(titles.length);
        return titles.map((t, idx) => work({ annictId: idx + 1, title: t }));
      }),
      { maxBatchSize: 2 },
    );
    const searcher = mockSearcher(() => []);
    const { stats } = await matchDanimeWorks(
      searcher,
      [
        { danimeWorkId: "1", title: "作品A", targetState: "WATCHED" },
        { danimeWorkId: "2", title: "作品B", targetState: "WATCHED" },
        { danimeWorkId: "3", title: "作品C", targetState: "WATCHED" },
        { danimeWorkId: "4", title: "作品D", targetState: "WATCHED" },
        { danimeWorkId: "5", title: "作品E", targetState: "WATCHED" },
      ],
      undefined,
      { localSearch },
    );
    expect(receivedBatchSizes).toEqual([2, 2, 1]);
    expect(stats.localPassSearches).toBe(3);
  });

  it("localSearch の候補は Annict 側の候補プールに合流する", async () => {
    const localSearch = vi.fn(async (titles: string[]) =>
      titles.flatMap((t) =>
        t === "無職転生" ? [work({ annictId: 3, title: "無職転生Ⅱ" })] : [],
      ),
    );
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "無職転生"
          ? [
              work({ annictId: 4, title: "無職転生" }),
              work({ annictId: 5, title: "無職転生　" }),
            ]
          : [],
      ),
    );
    const { results } = await matchDanimeWorks(
      searcher,
      [{ danimeWorkId: "1", title: "無職転生", targetState: "WATCHED" }],
      undefined,
      { localSearch },
    );
    expect(results[0]?.status).toBe("candidates");
    expect(results[0]?.work).toBeNull();
    expect(results[0]?.candidates.map((c) => c.annictWorkId)).toEqual(
      expect.arrayContaining([3, 4, 5]),
    );
    const sentToAnnict = searcher.mock.calls.flatMap((c) => c[0]);
    expect(sentToAnnict).toContain("無職転生");
  });

  it("localSearch がスキップ（null）しても Annict 側で照合を続ける", async () => {
    const localSearch = vi.fn(async () => null);
    const searcher = mockSearcher((titles) =>
      titles.flatMap((t) =>
        t === "鬼滅の刃" ? [work({ annictId: 1, title: "鬼滅の刃" })] : [],
      ),
    );
    const { results, stats } = await matchDanimeWorks(
      searcher,
      [{ danimeWorkId: "1", title: "鬼滅の刃", targetState: "WATCHED" }],
      undefined,
      { localSearch },
    );
    expect(results[0]?.status).toBe("exact");
    expect(stats.localPassSearches).toBe(0);
    expect(stats.pending).toBe(0);
  });
});
