import { describe, it, expect, beforeEach } from "vitest";
import { env } from "cloudflare:workers";
import { setupTestDb } from "../../test-utils/setup-db";
import {
  annictCreditSweeps,
  annictWorkCastCredits,
  annictWorkStaffCredits,
  annictWorks,
} from "@api/db/schema";
import { nextAnnictSeason, syncAnnictCredits } from "./sync";

type Node = {
  annictId: number;
  title: string;
  staffs: {
    annictId: number;
    kind: "Person" | "Organization";
    id: number;
    role: string;
  }[];
  casts: {
    annictId: number;
    personId: number;
    personName: string;
    character: string;
  }[];
};

function node(n: Node) {
  return {
    id: `W${n.annictId}`,
    annictId: n.annictId,
    malAnimeId: null,
    title: n.title,
    titleKana: null,
    titleEn: null,
    seasonName: "SPRING",
    seasonYear: 2026,
    media: "TV",
    watchersCount: 10,
    image: null,
    staffs: {
      nodes: n.staffs.map((s, i) => ({
        annictId: s.annictId,
        name: `名前${s.id}`,
        roleText: s.role,
        sortNumber: i,
        resource: { __typename: s.kind, annictId: s.id },
      })),
    },
    casts: {
      nodes: n.casts.map((c, i) => ({
        annictId: c.annictId,
        sortNumber: i,
        person: { annictId: c.personId, name: c.personName },
        character: { name: c.character },
      })),
    },
  };
}

/** 呼ばれた変数を記録し、順に用意したページを返す偽の Annict。 */
function fakeAnnict(
  pages: (vars: { seasons?: string[]; after: string | null }) => {
    nodes: ReturnType<typeof node>[];
    hasNextPage: boolean;
    endCursor: string | null;
  },
) {
  const calls: { seasons?: string[]; after: string | null }[] = [];
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body: { variables: { seasons?: string[]; after: string | null } } =
      JSON.parse(init?.body as string);
    calls.push(body.variables);
    const page = pages(body.variables);
    return Response.json({
      data: {
        searchWorks: {
          pageInfo: {
            hasNextPage: page.hasNextPage,
            endCursor: page.endCursor,
          },
          nodes: page.nodes,
        },
      },
    });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const WORK = node({
  annictId: 501,
  title: "作品A",
  staffs: [
    { annictId: 1, kind: "Person", id: 11, role: "監督" },
    { annictId: 2, kind: "Organization", id: 21, role: "アニメーション制作" },
  ],
  casts: [
    { annictId: 3, personId: 31, personName: "声優A", character: "主人公" },
  ],
});

const NOW = new Date("2026-04-10T00:00:00Z");

describe("syncAnnictCredits", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
  });

  it("今期・来期と全作品の巡回を 1 ページずつ進め、作品とクレジットを保存する", async () => {
    const { fetchImpl, calls } = fakeAnnict(() => ({
      nodes: [WORK],
      hasNextPage: true,
      endCursor: "c1",
    }));

    await syncAnnictCredits(db, "token", { now: NOW, fetchImpl });

    expect(calls).toEqual([
      { seasons: ["2026-spring", "2026-summer"], after: null, first: 10 },
      { after: null, first: 10 },
    ]);
    const works = await db.select().from(annictWorks);
    expect(works.map((w) => w.title)).toEqual(["作品A"]);
    const staffs = await db.select().from(annictWorkStaffCredits);
    expect(
      staffs.map((s) => [s.resourceKind, s.resourceAnnictId, s.roleText]),
    ).toEqual([
      ["person", 11, "監督"],
      ["organization", 21, "アニメーション制作"],
    ]);
    const casts = await db.select().from(annictWorkCastCredits);
    expect(casts.map((c) => [c.personAnnictId, c.characterName])).toEqual([
      [31, "主人公"],
    ]);
    const sweeps = await db.select().from(annictCreditSweeps);
    expect(sweeps.map((s) => [s.key, s.cursor, s.completedAt])).toEqual(
      expect.arrayContaining([
        ["season:2026-spring", "c1", null],
        ["all", "c1", null],
      ]),
    );
  });

  it("次の回は前回のカーソルから続け、最後のページで巡回を終える", async () => {
    let page = 0;
    const { fetchImpl, calls } = fakeAnnict(() => {
      page += 1;
      return page <= 2
        ? { nodes: [WORK], hasNextPage: true, endCursor: "c1" }
        : { nodes: [], hasNextPage: false, endCursor: null };
    });

    await syncAnnictCredits(db, "token", { now: NOW, fetchImpl });
    await syncAnnictCredits(db, "token", { now: NOW, fetchImpl });

    expect(calls.slice(2).map((c) => c.after)).toEqual(["c1", "c1"]);
    const sweeps = await db.select().from(annictCreditSweeps);
    for (const sweep of sweeps) {
      expect(sweep.cursor).toBeNull();
      expect(sweep.completedAt).toEqual(NOW);
    }
  });

  it("巡回を終えたら間隔を空けるまで Annict に問い合わせない", async () => {
    const { fetchImpl, calls } = fakeAnnict(() => ({
      nodes: [],
      hasNextPage: false,
      endCursor: null,
    }));
    await syncAnnictCredits(db, "token", { now: NOW, fetchImpl });
    expect(calls).toHaveLength(2);

    const nextDay = new Date(NOW.getTime() + 25 * 60 * 60 * 1000);
    await syncAnnictCredits(db, "token", { now: nextDay, fetchImpl });
    // 季節の巡回は 1 日で再開し、全作品の巡回は 30 日空ける
    expect(calls).toHaveLength(3);
    expect(calls[2]?.seasons).toEqual(["2026-spring", "2026-summer"]);
  });

  it("クレジットが変わっていない作品は書き直さず、変わった作品だけ入れ替える", async () => {
    let current = WORK;
    const { fetchImpl } = fakeAnnict(() => ({
      nodes: [current],
      hasNextPage: true,
      endCursor: "c1",
    }));
    expect(await syncAnnictCredits(db, "token", { now: NOW, fetchImpl })).toBe(
      1,
    );
    expect(await syncAnnictCredits(db, "token", { now: NOW, fetchImpl })).toBe(
      0,
    );

    current = node({
      annictId: 501,
      title: "作品A",
      staffs: [{ annictId: 1, kind: "Person", id: 11, role: "総監督" }],
      casts: [],
    });
    expect(await syncAnnictCredits(db, "token", { now: NOW, fetchImpl })).toBe(
      1,
    );
    const staffs = await db.select().from(annictWorkStaffCredits);
    expect(staffs.map((s) => s.roleText)).toEqual(["総監督"]);
    expect(await db.select().from(annictWorkCastCredits)).toEqual([]);
  });
});

describe("syncAnnictCredits（書き込みの失敗）", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
  });

  it("書き込めないページがあっても巡回は先へ進む", async () => {
    // キャストの ID が重複していると主キー違反で書き込めない
    const broken = node({
      annictId: 502,
      title: "壊れた作品",
      staffs: [],
      casts: [
        { annictId: 9, personId: 31, personName: "声優A", character: "甲" },
        { annictId: 9, personId: 32, personName: "声優B", character: "乙" },
      ],
    });
    const { fetchImpl } = fakeAnnict(() => ({
      nodes: [broken],
      hasNextPage: true,
      endCursor: "c1",
    }));

    await syncAnnictCredits(db, "token", { now: NOW, fetchImpl });

    const sweeps = await db.select().from(annictCreditSweeps);
    expect(sweeps.map((s) => s.cursor)).toEqual(["c1", "c1"]);
  });
});

describe("nextAnnictSeason", () => {
  it("秋の次は翌年の冬", () => {
    expect(nextAnnictSeason("2026-autumn")).toBe("2027-winter");
    expect(nextAnnictSeason("2026-winter")).toBe("2026-spring");
  });
});
