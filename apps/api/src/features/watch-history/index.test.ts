import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { watchHistory } from "@api/features/watch-history";
import {
  users,
  annictWorks,
  watchHistory as watchHistoryTable,
} from "@api/db/schema";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_testwh001";
const ANNICT_WORK_ID = 12345;

function mockAnnictLibrary(
  nodes: {
    annictId: number;
    state: string | null;
    title?: string;
    malAnimeId?: string | null;
    recommendedImageUrl?: string | null;
    watchersCount?: number | null;
    workMissing?: boolean;
  }[],
): void {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        data: {
          viewer: {
            libraryEntries: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: nodes.map((n) => ({
                status: n.state === null ? null : { state: n.state },
                work: n.workMissing
                  ? null
                  : {
                      annictId: n.annictId,
                      title: n.title ?? `作品${n.annictId}`,
                      titleKana: null,
                      titleEn: null,
                      seasonName: null,
                      seasonYear: null,
                      watchersCount: n.watchersCount ?? null,
                      malAnimeId: n.malAnimeId ?? null,
                      image: {
                        internalUrl: null,
                        recommendedImageUrl: n.recommendedImageUrl ?? null,
                        facebookOgImageUrl: null,
                        twitterBiggerAvatarUrl: null,
                        twitterAvatarUrl: null,
                        twitterNormalAvatarUrl: null,
                        twitterMiniAvatarUrl: null,
                      },
                    },
              })),
            },
          },
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
}

function mockAnnictUpdate(
  opts: {
    nodeId?: string;
    searchEmpty?: boolean;
    updateFails?: boolean;
  } = {},
): Mock<typeof fetch> {
  const nodeId = opts.nodeId ?? "Work-1";
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_input, init) => {
      const body = JSON.parse((init?.body as string) ?? "{}");
      const query: string = body.query ?? "";
      if (query.includes("updateStatus")) {
        if (opts.updateFails) {
          return new Response("server error", { status: 500 });
        }
        return new Response(
          JSON.stringify({
            data: { updateStatus: { clientMutationId: null } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (query.includes("searchWorks")) {
        const annictId: number = body.variables?.annictIds?.[0];
        return new Response(
          JSON.stringify({
            data: {
              searchWorks: {
                nodes: opts.searchEmpty
                  ? []
                  : [
                      {
                        id: nodeId,
                        annictId,
                        title: `作品${annictId}`,
                        titleKana: null,
                        titleEn: null,
                        seasonName: null,
                        seasonYear: null,
                        image: { recommendedImageUrl: null },
                      },
                    ],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
}

const ANNICT_HEADER = { "X-Annict-Token": "tok_test" };

const PUT_HEADER = { "Content-Type": "application/json", ...ANNICT_HEADER };

type TestEnv = {
  Bindings: {
    DB: D1Database;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
  };
  Variables: {
    clerkUserId: string;
  };
};

const TEST_BINDINGS = {
  DB: env.DB,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/me/watch-histories", watchHistory);
  return app;
}

describe("視聴履歴 API", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    vi.restoreAllMocks();

    const now = new Date();
    await db.insert(users).values({
      id: USER_ID,
      username: "テストユーザー",
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(annictWorks).values({
      annictWorkId: ANNICT_WORK_ID,
      nodeId: "Work-12345",
      title: "テストアニメ",
      updatedAt: now,
    });
  });

  describe("認証なし", () => {
    it("GET /me/watch-histories/states: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
    });

    it("GET /me/watch-histories/items: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/items",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
    });

    it("GET /me/watch-histories/summary: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/summary",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
    });
  });

  describe("認証あり", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue({
        userId: USER_ID,
      } as ReturnType<typeof getAuth>);
    });

    it("旧 GET /me/watch-histories は削除済みで 404 を返す", async () => {
      const res = await buildApp().request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(404);
    });

    it("GET /me/watch-histories/states: X-Annict-Token が無ければ 401", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_required");
    });

    it("GET /me/watch-histories/states: Annict ライブラリが空なら空配列", async () => {
      mockAnnictLibrary([]);
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ items: unknown[] }>();
      expect(body).toEqual({ items: [] });
    });

    it("GET /me/watch-histories/states: Annict libraryEntries を read-through 全置換し軽量一覧を返す", async () => {
      const app = buildApp();
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHING",
        updatedAt: new Date(),
      });

      const NEW_WORK = 67890;
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHED", title: "テストアニメ" },
        { annictId: NEW_WORK, state: "WANNA_WATCH", title: "新規アニメ" },
      ]);

      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        items: { annictWorkId: number; state: string }[];
      }>();
      expect(body.items).toHaveLength(2);
      expect(
        body.items.find((h) => h.annictWorkId === ANNICT_WORK_ID)?.state,
      ).toBe("WATCHED");
      expect(body.items.find((h) => h.annictWorkId === NEW_WORK)?.state).toBe(
        "WANNA_WATCH",
      );
      expect(Object.keys(body.items[0]!).toSorted()).toEqual([
        "annictWorkId",
        "state",
      ]);
    });

    it("GET /me/watch-histories/states: Annict の viewer が欠けても既存履歴を消さない", async () => {
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHING",
        updatedAt: new Date(),
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(JSON.stringify({ data: { viewer: null } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

      const res = await buildApp().request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(502);
      const stored = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, ANNICT_WORK_ID)),
      });
      expect(stored?.state).toBe("WATCHING");
    });

    it("GET /me/watch-histories/states: 取得不能な作品を残して正常な作品を同期する", async () => {
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHED",
        updatedAt: new Date(),
      });
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHED", workMissing: true },
        { annictId: 67890, state: "WATCHING" },
      ]);

      const res = await buildApp().request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        items: { annictWorkId: number; state: string }[];
      }>();
      expect(body.items).toEqual(
        expect.arrayContaining([
          { annictWorkId: ANNICT_WORK_ID, state: "WATCHED" },
          { annictWorkId: 67890, state: "WATCHING" },
        ]),
      );
      expect(body.items).toHaveLength(2);
    });

    it("GET /me/watch-histories/states: 部分応答でも work が解決できたステータス解除は反映する", async () => {
      const MISSING_WORK_ID = 67890;
      await db.insert(annictWorks).values({
        annictWorkId: MISSING_WORK_ID,
        title: "取得不能な作品",
        updatedAt: new Date(),
      });
      await db.insert(watchHistoryTable).values([
        {
          userId: USER_ID,
          annictWorkId: ANNICT_WORK_ID,
          state: "WATCHING",
          updatedAt: new Date(),
        },
        {
          userId: USER_ID,
          annictWorkId: MISSING_WORK_ID,
          state: "WATCHED",
          updatedAt: new Date(),
        },
      ]);

      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: null },
        { annictId: MISSING_WORK_ID, state: "WATCHED", workMissing: true },
      ]);

      const res = await buildApp().request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        items: { annictWorkId: number; state: string }[];
      }>();
      expect(body.items).toEqual([
        { annictWorkId: MISSING_WORK_ID, state: "WATCHED" },
      ]);
    });

    it("GET /me/watch-histories/states: watchersCount をキャッシュして /items の応答に載せる", async () => {
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHED", watchersCount: 1234 },
      ]);

      const app = buildApp();
      const indexRes = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(indexRes.status).toBe(200);

      const itemsRes = await app.request(
        "/me/watch-histories/items",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(itemsRes.status).toBe(200);
      const body = await itemsRes.json<{
        items: { annictWorkId: number; watchersCount: number | null }[];
      }>();
      expect(body.items).toHaveLength(1);
      expect(body.items[0]?.watchersCount).toBe(1234);

      const row = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, ANNICT_WORK_ID),
      });
      expect(row?.watchersCount).toBe(1234);
    });

    it("GET /me/watch-histories/states: NO_STATE の作品は履歴に含めない", async () => {
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHING" },
        { annictId: 67890, state: "NO_STATE", title: "未設定作品" },
      ]);

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ items: { annictWorkId: number }[] }>();
      expect(body.items).toHaveLength(1);
      expect(body.items[0]?.annictWorkId).toBe(ANNICT_WORK_ID);
    });

    it("GET /me/watch-histories/states: 外部補完は直接実行せず、cron の解決対象として未解決行を残す", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch");
      mockAnnictLibrary([
        {
          annictId: 888,
          state: "WATCHING",
          title: "HTTP 画像作品",
          malAnimeId: "5678",
          recommendedImageUrl: "http://images.example.invalid/poster.jpg",
        },
      ]);
      const app = buildApp();

      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const row = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, 888),
      });
      expect(row?.malAnimeId).toBe(5678);
      expect(row?.imageSource).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("GET /me/watch-histories/states: Annict が 401 ならトークン無効として 401", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("unauthorized", { status: 401 }),
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_invalid");
    });

    it("GET /me/watch-histories/states: Annict が 5xx なら 502", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("server error", { status: 500 }),
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(502);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_upstream");
    });

    it("GET /me/watch-histories/items: カーソルページングで重複・欠落なく全件取得できる（updatedAt / seasonYear / watchersCount）", async () => {
      const t1 = new Date("2026-01-01T00:00:00Z");
      const t2 = new Date("2026-02-01T00:00:00Z");
      const t3 = new Date("2026-03-01T00:00:00Z");
      await db.insert(annictWorks).values([
        {
          annictWorkId: 101,
          title: "冬アニメ",
          seasonName: "2024-winter",
          seasonYear: 2024,
          watchersCount: 500,
          updatedAt: t1,
        },
        {
          annictWorkId: 102,
          title: "秋アニメ",
          seasonName: "2024-autumn",
          seasonYear: 2024,
          watchersCount: 2000,
          updatedAt: t2,
        },
        {
          annictWorkId: 103,
          title: "年不明アニメ",
          seasonName: null,
          seasonYear: null,
          watchersCount: null,
          updatedAt: t2,
        },
        {
          annictWorkId: 104,
          title: "旧作人気アニメ",
          seasonName: "2018-summer",
          seasonYear: 2018,
          watchersCount: 5000,
          updatedAt: t3,
        },
      ]);
      await db.insert(watchHistoryTable).values([
        { userId: USER_ID, annictWorkId: 101, state: "WATCHED", updatedAt: t1 },
        { userId: USER_ID, annictWorkId: 102, state: "WATCHED", updatedAt: t2 },
        {
          userId: USER_ID,
          annictWorkId: 103,
          state: "WATCHING",
          updatedAt: t2,
        },
        { userId: USER_ID, annictWorkId: 104, state: "WATCHED", updatedAt: t3 },
      ]);

      const app = buildApp();
      const collectAll = async (sort: string) => {
        const ids: number[] = [];
        let cursor: string | null = null;
        for (let page = 0; page < 5; page++) {
          const qs = new URLSearchParams({ sort, limit: "2" });
          if (cursor) qs.set("cursor", cursor);
          const res = await app.request(
            `/me/watch-histories/items?${qs.toString()}`,
            { method: "GET" },
            TEST_BINDINGS,
          );
          expect(res.status).toBe(200);
          const body = await res.json<{
            items: { annictWorkId: number }[];
            nextCursor: string | null;
            totalCount: number;
            allCount: number;
          }>();
          expect(body.totalCount).toBe(4);
          expect(body.allCount).toBe(4);
          ids.push(...body.items.map((item) => item.annictWorkId));
          cursor = body.nextCursor;
          if (!cursor) break;
        }
        expect(cursor).toBeNull();
        return ids;
      };

      expect(await collectAll("updatedAt")).toEqual([104, 103, 102, 101]);
      expect(await collectAll("seasonYear")).toEqual([102, 101, 104, 103]);
      expect(await collectAll("watchersCount")).toEqual([104, 102, 101, 103]);
    });

    it("GET /me/watch-histories/items: states / decade / season(fall含む) / q で絞り込める", async () => {
      const now = new Date("2026-10-15T00:00:00Z");
      await db.insert(annictWorks).values([
        {
          annictWorkId: 201,
          title: "Re:ゼロから始める異世界生活",
          titleKana: "リゼロカラハジメルイセカイセイカツ",
          titleEn: "Re:Zero",
          seasonName: "2026-fall",
          seasonYear: 2026,
          updatedAt: now,
        },
        {
          annictWorkId: 202,
          title: "進撃の巨人",
          titleKana: "シンゲキノキョジン",
          titleEn: "Attack on Titan",
          seasonName: "2013-spring",
          seasonYear: 2013,
          updatedAt: now,
        },
        {
          annictWorkId: 203,
          title: "年不明作品",
          seasonName: null,
          seasonYear: null,
          updatedAt: now,
        },
      ]);
      await db.insert(watchHistoryTable).values([
        {
          userId: USER_ID,
          annictWorkId: 201,
          state: "WATCHING",
          updatedAt: now,
        },
        {
          userId: USER_ID,
          annictWorkId: 202,
          state: "WATCHED",
          updatedAt: now,
        },
        {
          userId: USER_ID,
          annictWorkId: 203,
          state: "ON_HOLD",
          updatedAt: now,
        },
      ]);

      const app = buildApp();

      // states 複数指定
      const byStates = await app.request(
        "/me/watch-histories/items?states=WATCHING,ON_HOLD",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const byStatesBody = await byStates.json<{
        items: { annictWorkId: number }[];
        totalCount: number;
        allCount: number;
      }>();
      expect(
        byStatesBody.items.map((i) => i.annictWorkId).toSorted((a, b) => a - b),
      ).toEqual([201, 203]);
      expect(byStatesBody.totalCount).toBe(2);
      expect(byStatesBody.allCount).toBe(3);

      // season: autumn 指定で fall 表記の作品もヒット
      const bySeason = await app.request(
        "/me/watch-histories/items?states=WATCHING&season=2026-autumn",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const bySeasonBody = await bySeason.json<{
        items: { annictWorkId: number }[];
      }>();
      expect(bySeasonBody.items.map((i) => i.annictWorkId)).toEqual([201]);

      // decade: 2010 / unknown
      const byDecade = await app.request(
        "/me/watch-histories/items?decade=2010",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(
        (
          await byDecade.json<{ items: { annictWorkId: number }[] }>()
        ).items.map((i) => i.annictWorkId),
      ).toEqual([202]);

      const byUnknown = await app.request(
        "/me/watch-histories/items?decade=unknown",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(
        (
          await byUnknown.json<{ items: { annictWorkId: number }[] }>()
        ).items.map((i) => i.annictWorkId),
      ).toEqual([203]);

      // q: ひらがな検索で titleKana に一致
      const byKana = await app.request(
        `/me/watch-histories/items?q=${encodeURIComponent("りぜろ")}`,
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(
        (await byKana.json<{ items: { annictWorkId: number }[] }>()).items.map(
          (i) => i.annictWorkId,
        ),
      ).toEqual([201]);

      // q: 英語タイトル大文字小文字無視
      const byEn = await app.request(
        `/me/watch-histories/items?q=${encodeURIComponent("attack on")}`,
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(
        (await byEn.json<{ items: { annictWorkId: number }[] }>()).items.map(
          (i) => i.annictWorkId,
        ),
      ).toEqual([202]);
    });

    it("GET /me/watch-histories/items: 不正なカーソルは 400 invalid_cursor を返す", async () => {
      const res = await buildApp().request(
        "/me/watch-histories/items?cursor=invalid",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
      expect((await res.json<{ code: string }>()).code).toBe("invalid_cursor");
    });

    it("GET /me/watch-histories/summary: 件数・完走率・ジャンル・年代・月別集計を返す", async () => {
      await db.insert(annictWorks).values([
        {
          annictWorkId: 301,
          title: "作品1",
          seasonYear: 2024,
          genres: ["アクション", "SF"],
          updatedAt: new Date("2026-03-10T00:00:00Z"),
        },
        {
          annictWorkId: 302,
          title: "作品2",
          seasonYear: 2015,
          genres: ["アクション"],
          updatedAt: new Date("2026-03-20T00:00:00Z"),
        },
        {
          annictWorkId: 303,
          title: "作品3",
          seasonYear: null,
          genres: ["ドラマ"],
          updatedAt: new Date("2026-05-01T00:00:00Z"),
        },
      ]);
      await db.insert(watchHistoryTable).values([
        {
          userId: USER_ID,
          annictWorkId: 301,
          state: "WATCHED",
          updatedAt: new Date("2026-03-10T00:00:00Z"),
        },
        {
          userId: USER_ID,
          annictWorkId: 302,
          state: "WATCHING",
          updatedAt: new Date("2026-03-20T00:00:00Z"),
        },
        {
          userId: USER_ID,
          annictWorkId: 303,
          state: "WANNA_WATCH",
          updatedAt: new Date("2026-05-01T00:00:00Z"),
        },
      ]);

      const res = await buildApp().request(
        "/me/watch-histories/summary?year=2026&tzOffsetMinutes=-540",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<{
        totalCount: number;
        statusCounts: Record<string, number>;
        completionRate: number | null;
        topGenres: { genre: string; count: number; percent: number }[];
        decades: (number | "unknown")[];
        currentYear: number;
        yearlyTotal: number;
        monthlyCounts: number[];
      }>();
      expect(body.totalCount).toBe(3);
      expect(body.statusCounts).toEqual({
        WATCHING: 1,
        WATCHED: 1,
        WANNA_WATCH: 1,
        ON_HOLD: 0,
        STOP_WATCHING: 0,
      });
      expect(body.completionRate).toBe(50);
      expect(body.topGenres[0]).toMatchObject({
        genre: "アクション",
        count: 2,
        percent: 100,
      });
      expect(body.decades).toEqual([2020, 2010, "unknown"]);
      expect(body.currentYear).toBe(2026);
      expect(body.yearlyTotal).toBe(2);
      expect(body.monthlyCounts[2]).toBe(2);
      expect(body.monthlyCounts[4]).toBe(0);
    });

    it("PUT /me/watch-histories/:annictWorkId: Annict updateStatus 成功でキャッシュに反映する", async () => {
      const fetchMock = mockAnnictUpdate({ nodeId: "Work-12345" });
      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        annictWorkId: number;
        state: string;
      }>();
      expect(body.annictWorkId).toBe(ANNICT_WORK_ID);
      expect(body.state).toBe("WATCHING");
      expect(body).toEqual(
        expect.objectContaining({
          title: "テストアニメ",
          hostedImageUrl: expect.stringContaining(
            `/images/works/${ANNICT_WORK_ID}`,
          ),
        }),
      );

      const updateCall = fetchMock.mock.calls.find((call) => {
        const init = call[1] as RequestInit;
        return (JSON.parse(init.body as string).query ?? "").includes(
          "updateStatus",
        );
      });
      expect(updateCall).toBeDefined();
      const vars = JSON.parse(
        (updateCall![1] as RequestInit).body as string,
      ).variables;
      expect(vars.workId).toBe("Work-12345");
      expect(vars.state).toBe("WATCHING");
    });

    it("PUT /me/watch-histories/:annictWorkId: ステータスを更新できる（upsert）", async () => {
      mockAnnictUpdate({ nodeId: "Work-12345" });
      const app = buildApp();

      await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHED" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ state: string }>();
      expect(body.state).toBe("WATCHED");
    });

    it("PUT /me/watch-histories/:annictWorkId: X-Annict-Token が無ければ 401", async () => {
      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_required");
    });

    it("PUT /me/watch-histories/:annictWorkId: nodeId 未取得なら searchWorks で解決して更新", async () => {
      await db.insert(annictWorks).values({
        annictWorkId: 67890,
        nodeId: null,
        title: "未キャッシュ作品",
        updatedAt: new Date(),
      });

      const fetchMock = mockAnnictUpdate({ nodeId: "Work-67890" });
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/67890",
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WANNA_WATCH" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const queries = fetchMock.mock.calls.map(
        (call) =>
          JSON.parse((call[1] as RequestInit).body as string).query as string,
      );
      expect(queries.some((q) => q.includes("searchWorks"))).toBe(true);
      expect(queries.some((q) => q.includes("updateStatus"))).toBe(true);

      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, 67890),
      });
      expect(cached?.nodeId).toBe("Work-67890");
    });

    it("PUT /me/watch-histories/:annictWorkId: searchWorks が空（作品なし）なら 404", async () => {
      mockAnnictUpdate({ searchEmpty: true });
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/99999",
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(404);
    });

    it("PUT /me/watch-histories/:annictWorkId: Annict が 401 なら annict_token_invalid で 401", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("unauthorized", { status: 401 }),
      );
      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_invalid");
    });

    it("PUT /me/watch-histories/:annictWorkId: Annict が 5xx なら 502", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("server error", { status: 500 }),
      );
      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(502);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_upstream");
    });

    it("PUT /me/watch-histories/:annictWorkId: Annict 更新失敗時はキャッシュを変更しない", async () => {
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHING",
        updatedAt: new Date(),
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("server error", { status: 500 }),
      );

      const app = buildApp();
      await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHED" }),
        },
        TEST_BINDINGS,
      );

      const row = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, ANNICT_WORK_ID)),
      });
      expect(row?.state).toBe("WATCHING");
    });

    it("PUT /me/watch-histories/:annictWorkId: searchWorks 解決後に更新失敗してもキャッシュを書き換えない", async () => {
      const UNCACHED = 67890;
      await db.insert(annictWorks).values({
        annictWorkId: UNCACHED,
        nodeId: null,
        title: "未キャッシュ作品",
        updatedAt: new Date(),
      });
      mockAnnictUpdate({ nodeId: "Work-67890", updateFails: true });

      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${UNCACHED}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(502);

      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, UNCACHED),
      });
      expect(cached?.nodeId).toBeNull();

      const row = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, UNCACHED)),
      });
      expect(row).toBeUndefined();
    });

    it("DELETE /me/watch-histories/:annictWorkId: X-Annict-Token が無ければ 401", async () => {
      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_required");
    });

    it("DELETE /me/watch-histories/:annictWorkId: Annict を NO_STATE に戻し D1 の行を削除する", async () => {
      const fetchMock = mockAnnictUpdate({ nodeId: "Work-12345" });
      const app = buildApp();
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHING",
        updatedAt: new Date(),
      });

      const deleteRes = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        { method: "DELETE", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(deleteRes.status).toBe(200);

      const updateCall = fetchMock.mock.calls.find((call) => {
        const init = call[1] as RequestInit;
        return (JSON.parse(init.body as string).query ?? "").includes(
          "updateStatus",
        );
      });
      const vars = JSON.parse(
        (updateCall![1] as RequestInit).body as string,
      ).variables;
      expect(vars.workId).toBe("Work-12345");
      expect(vars.state).toBe("NO_STATE");

      const row = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, ANNICT_WORK_ID)),
      });
      expect(row).toBeUndefined();
    });

    it("DELETE /me/watch-histories/:annictWorkId: nodeId 未取得なら searchWorks で解決して解除する", async () => {
      const UNCACHED = 67890;
      await db.insert(annictWorks).values({
        annictWorkId: UNCACHED,
        nodeId: null,
        title: "未キャッシュ作品",
        updatedAt: new Date(),
      });
      const fetchMock = mockAnnictUpdate({ nodeId: "Work-67890" });
      const app = buildApp();

      const res = await app.request(
        `/me/watch-histories/${UNCACHED}`,
        { method: "DELETE", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const queries = fetchMock.mock.calls.map(
        (call) =>
          JSON.parse((call[1] as RequestInit).body as string).query as string,
      );
      expect(queries.some((q) => q.includes("searchWorks"))).toBe(true);
      expect(queries.some((q) => q.includes("updateStatus"))).toBe(true);
    });

    it("DELETE /me/watch-histories/:annictWorkId: Annict 更新失敗時は D1 の行を残す", async () => {
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHING",
        updatedAt: new Date(),
      });
      mockAnnictUpdate({ nodeId: "Work-12345", updateFails: true });
      const app = buildApp();

      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        { method: "DELETE", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(502);

      const row = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, ANNICT_WORK_ID)),
      });
      expect(row?.state).toBe("WATCHING");
    });

    it("PUT /me/watch-histories/:annictWorkId: バリデーションエラー（不正なステータス）は 400", async () => {
      const app = buildApp();
      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "invalid_status" }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(400);
    });
  });

  describe("活動フィードへの記録", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue({
        userId: USER_ID,
      } as ReturnType<typeof getAuth>);
    });

    it("PUT: 新しいステータスの設定時に活動（watch_status）を記録する", async () => {
      mockAnnictUpdate({ nodeId: "Work-12345" });
      const app = buildApp();

      const res = await app.request(
        `/me/watch-histories/${ANNICT_WORK_ID}`,
        {
          method: "PUT",
          headers: PUT_HEADER,
          body: JSON.stringify({ state: "WATCHING" }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.userId).toBe(USER_ID);
      expect(rows[0]?.type).toBe("watch_status");
      expect(rows[0]?.annictWorkId).toBe(ANNICT_WORK_ID);
      expect(rows[0]?.meta).toBe(JSON.stringify({ state: "WATCHING" }));
    });

    it("PUT: 同じステータスへの再設定では活動を重複記録しない", async () => {
      mockAnnictUpdate({ nodeId: "Work-12345" });
      const app = buildApp();
      const put = () =>
        app.request(
          `/me/watch-histories/${ANNICT_WORK_ID}`,
          {
            method: "PUT",
            headers: PUT_HEADER,
            body: JSON.stringify({ state: "WATCHING" }),
          },
          TEST_BINDINGS,
        );
      await put();
      await put();

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(1);
    });

    it("PUT: ステータス変更は新しい活動として記録される", async () => {
      mockAnnictUpdate({ nodeId: "Work-12345" });
      const app = buildApp();
      const put = (state: string) =>
        app.request(
          `/me/watch-histories/${ANNICT_WORK_ID}`,
          {
            method: "PUT",
            headers: PUT_HEADER,
            body: JSON.stringify({ state }),
          },
          TEST_BINDINGS,
        );
      await put("WATCHING");
      await put("WATCHED");

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(2);
      expect(rows.map((r) => r.meta)).toEqual([
        JSON.stringify({ state: "WATCHING" }),
        JSON.stringify({ state: "WATCHED" }),
      ]);
    });

    it("GET /me/watch-histories/states: read-through 同期では活動を記録しない", async () => {
      mockAnnictLibrary([{ annictId: ANNICT_WORK_ID, state: "WATCHED" }]);
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/states",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(0);
    });
  });

  describe("GET /me/watch-histories/progress", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue({
        userId: USER_ID,
      } as ReturnType<typeof getAuth>);
    });

    it("指定シーズンの視聴中作品の話数進捗を返す", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              viewer: {
                libraryEntries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    {
                      work: {
                        annictId: 101,
                        episodesCount: 12,
                        noEpisodes: false,
                        episodes: {
                          pageInfo: { hasNextPage: false, endCursor: "ep-3" },
                          nodes: [
                            { viewerDidTrack: true },
                            { viewerDidTrack: true },
                            { viewerDidTrack: true },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/progress?season=2026-autumn",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        items: [
          { annictWorkId: 101, watchedEpisodesCount: 3, episodesCount: 12 },
        ],
      });
    });

    it("100 話を超える作品は続きのエピソードも集計して返す", async () => {
      const tracked = (count: number) =>
        Array.from({ length: count }, () => ({ viewerDidTrack: true }));
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: {
                viewer: {
                  libraryEntries: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [
                      {
                        work: {
                          annictId: 101,
                          episodesCount: 150,
                          noEpisodes: false,
                          episodes: {
                            pageInfo: {
                              hasNextPage: true,
                              endCursor: "ep-100",
                            },
                            nodes: tracked(100),
                          },
                        },
                      },
                    ],
                  },
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: {
                searchWorks: {
                  nodes: [
                    {
                      annictId: 101,
                      episodes: {
                        pageInfo: { hasNextPage: false, endCursor: "ep-150" },
                        nodes: tracked(23),
                      },
                    },
                  ],
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/progress?season=2026-autumn",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        items: [
          { annictWorkId: 101, watchedEpisodesCount: 123, episodesCount: 150 },
        ],
      });
    });

    it("season が不正な形式なら 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/progress?season=invalid",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
    });

    it("X-Annict-Token が無ければ 401", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories/progress?season=2026-autumn",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(401);
    });
  });
});
