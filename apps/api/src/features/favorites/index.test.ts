import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { favorites } from "@api/features/favorites";
import {
  users,
  annictWorks,
  favorites as favoritesTable,
} from "@api/db/schema";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_testfav001";
const ANNICT_WORK_ID = 12345;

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
  app.route("/me/favorites", favorites);
  return app;
}

describe("お気に入り API", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();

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
      title: "テストアニメ",
      updatedAt: now,
    });
  });

  describe("認証なし", () => {
    it("GET /me/favorites/ids: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/favorites/ids",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
    });

    it("GET /me/favorites/items: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/favorites/items",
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

    it("旧 GET /me/favorites は削除済みで 404 を返す", async () => {
      const res = await buildApp().request(
        "/me/favorites",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(404);
    });

    it("GET /me/favorites/ids: 初期状態は空配列", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/favorites/ids",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ annictWorkIds: number[] }>();
      expect(body).toEqual({ annictWorkIds: [] });
    });

    it("GET /me/favorites/items: 初期状態は空ページ", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/favorites/items",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        items: unknown[];
        nextCursor: string | null;
        totalCount: number;
        allCount: number;
      }>();
      expect(body).toEqual({
        items: [],
        nextCursor: null,
        totalCount: 0,
        allCount: 0,
      });
    });

    it("POST /me/favorites/:annictWorkId: お気に入りに追加できる", async () => {
      const app = buildApp();
      const res = await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(201);
      const body = await res.json<{ annictWorkId: number }>();
      expect(body.annictWorkId).toBe(ANNICT_WORK_ID);
    });

    it("POST /me/favorites/:annictWorkId: 重複追加しても成功する（冪等）", async () => {
      const app = buildApp();

      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );
      const res = await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(201);

      const getRes = await app.request(
        "/me/favorites/ids",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const body = await getRes.json<{ annictWorkIds: number[] }>();
      expect(body.annictWorkIds).toEqual([ANNICT_WORK_ID]);
    });

    it("POST /me/favorites/:annictWorkId: 追加後 /ids と /items で取得できる", async () => {
      const app = buildApp();

      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      const idsRes = await app.request(
        "/me/favorites/ids",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(idsRes.status).toBe(200);
      expect(await idsRes.json<{ annictWorkIds: number[] }>()).toEqual({
        annictWorkIds: [ANNICT_WORK_ID],
      });

      const itemsRes = await app.request(
        "/me/favorites/items",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(itemsRes.status).toBe(200);
      const body = await itemsRes.json<{
        items: { annictWorkId: number; hostedImageUrl: string | null }[];
        nextCursor: string | null;
        totalCount: number;
        allCount: number;
      }>();
      expect(body.items).toHaveLength(1);
      expect(body.items[0]?.annictWorkId).toBe(ANNICT_WORK_ID);
      expect(body.items[0]?.hostedImageUrl).toContain(
        `/images/works/${ANNICT_WORK_ID}`,
      );
      expect(body.totalCount).toBe(1);
      expect(body.allCount).toBe(1);
      expect(body.nextCursor).toBeNull();
    });

    it("DELETE /me/favorites/:annictWorkId: お気に入りを削除できる", async () => {
      const app = buildApp();

      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      const deleteRes = await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );
      expect(deleteRes.status).toBe(200);

      const getRes = await app.request(
        "/me/favorites/ids",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const body = await getRes.json<{ annictWorkIds: number[] }>();
      expect(body.annictWorkIds).toEqual([]);
    });

    it("GET /me/favorites/items: カーソルページングで重複・欠落なく全件取得できる（addedAt / title / seasonYear / watchersCount）", async () => {
      const t1 = new Date("2026-01-01T00:00:00Z");
      const t2 = new Date("2026-02-01T00:00:00Z");
      const t3 = new Date("2026-03-01T00:00:00Z");
      await db.insert(annictWorks).values([
        {
          annictWorkId: 401,
          title: "いぬアニメ",
          titleKana: "イヌアニメ",
          seasonName: "2024-winter",
          seasonYear: 2024,
          watchersCount: 500,
          updatedAt: t1,
        },
        {
          annictWorkId: 402,
          title: "あめアニメ",
          titleKana: "アメアニメ",
          seasonName: "2024-autumn",
          seasonYear: 2024,
          watchersCount: 2000,
          updatedAt: t2,
        },
        {
          annictWorkId: 403,
          title: "うみアニメ",
          titleKana: "ウミアニメ",
          seasonName: null,
          seasonYear: null,
          watchersCount: null,
          updatedAt: t2,
        },
        {
          annictWorkId: 404,
          title: "えきアニメ",
          titleKana: "エキアニメ",
          seasonName: "2018-summer",
          seasonYear: 2018,
          watchersCount: 5000,
          updatedAt: t3,
        },
      ]);
      await db.insert(favoritesTable).values([
        { userId: USER_ID, annictWorkId: 401, createdAt: t1 },
        { userId: USER_ID, annictWorkId: 402, createdAt: t2 },
        { userId: USER_ID, annictWorkId: 403, createdAt: t2 },
        { userId: USER_ID, annictWorkId: 404, createdAt: t3 },
      ]);

      const app = buildApp();
      const collectAll = async (sort: string) => {
        const ids: number[] = [];
        let cursor: string | null = null;
        for (let page = 0; page < 5; page++) {
          const qs = new URLSearchParams({ sort, limit: "2" });
          if (cursor) qs.set("cursor", cursor);
          const res = await app.request(
            `/me/favorites/items?${qs.toString()}`,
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

      expect(await collectAll("addedAt")).toEqual([404, 403, 402, 401]);
      expect(await collectAll("title")).toEqual([402, 401, 403, 404]);
      expect(await collectAll("seasonYear")).toEqual([402, 401, 404, 403]);
      expect(await collectAll("watchersCount")).toEqual([404, 402, 401, 403]);
    });

    it("GET /me/favorites/items: q でタイトル・ひらがな・英語タイトルを絞り込める", async () => {
      const now = new Date();
      await db.insert(annictWorks).values([
        {
          annictWorkId: 501,
          title: "Re:ゼロから始める異世界生活",
          titleKana: "リゼロカラハジメルイセカイセイカツ",
          titleEn: "Re:Zero",
          updatedAt: now,
        },
        {
          annictWorkId: 502,
          title: "鬼滅の刃",
          titleKana: "キメツノヤイバ",
          titleEn: "Demon Slayer",
          updatedAt: now,
        },
      ]);
      await db.insert(favoritesTable).values([
        { userId: USER_ID, annictWorkId: 501, createdAt: now },
        { userId: USER_ID, annictWorkId: 502, createdAt: now },
      ]);

      const app = buildApp();
      const byKana = await app.request(
        `/me/favorites/items?q=${encodeURIComponent("りぜろ")}`,
        { method: "GET" },
        TEST_BINDINGS,
      );
      const byKanaBody = await byKana.json<{
        items: { annictWorkId: number }[];
        totalCount: number;
        allCount: number;
      }>();
      expect(byKanaBody.items.map((i) => i.annictWorkId)).toEqual([501]);
      expect(byKanaBody.totalCount).toBe(1);
      expect(byKanaBody.allCount).toBe(2);

      const byEn = await app.request(
        `/me/favorites/items?q=${encodeURIComponent("demon")}`,
        { method: "GET" },
        TEST_BINDINGS,
      );
      const byEnBody = await byEn.json<{ items: { annictWorkId: number }[] }>();
      expect(byEnBody.items.map((i) => i.annictWorkId)).toEqual([502]);
    });

    it("GET /me/favorites/items: 不正なカーソルは 400 invalid_cursor を返す", async () => {
      const res = await buildApp().request(
        "/me/favorites/items?cursor=bad_cursor",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
      expect((await res.json<{ code: string }>()).code).toBe("invalid_cursor");
    });

    it("POST /me/favorites/:annictWorkId: 存在しない作品IDは 404", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/favorites/99999",
        { method: "POST" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(404);
    });

    it("POST /me/favorites/:annictWorkId: 未キャッシュ作品でも X-Annict-Token があれば searchWorks で解決して追加できる", async () => {
      const UNCACHED = 67890;
      const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              searchWorks: {
                nodes: [
                  {
                    id: "Work-67890",
                    annictId: UNCACHED,
                    title: "検索ヒット作品",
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
        ),
      );

      const app = buildApp();
      const res = await app.request(
        `/me/favorites/${UNCACHED}`,
        { method: "POST", headers: { "X-Annict-Token": "tok_test" } },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(201);
      const body = await res.json<{ annictWorkId: number }>();
      expect(body.annictWorkId).toBe(UNCACHED);

      expect(fetchMock).toHaveBeenCalled();
      const firstFetchCall = fetchMock.mock.calls[0]!;
      const requestBody = JSON.parse(
        (firstFetchCall[1] as RequestInit).body as string,
      );
      expect(requestBody.variables.annictIds).toEqual([UNCACHED]);
      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, UNCACHED),
      });
      expect(cached?.nodeId).toBe("Work-67890");
      expect(cached?.title).toBe("検索ヒット作品");

      fetchMock.mockRestore();
    });

    it("POST /me/favorites/:annictWorkId: 未連携でも共用トークンがあれば未キャッシュ作品を解決して追加できる（issue #561）", async () => {
      const UNCACHED = 67891;
      const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              searchWorks: {
                nodes: [
                  {
                    id: "Work-67891",
                    annictId: UNCACHED,
                    title: "共用トークンで解決",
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
        ),
      );

      const app = buildApp();
      const res = await app.request(
        `/me/favorites/${UNCACHED}`,
        { method: "POST" },
        { ...TEST_BINDINGS, ANNICT_SHARED_READ_TOKEN: "tok_shared" },
      );

      expect(res.status).toBe(201);
      const init = fetchMock.mock.calls[0]![1] as RequestInit;
      expect(new Headers(init.headers).get("Authorization")).toBe(
        "Bearer tok_shared",
      );
      fetchMock.mockRestore();
    });

    it("POST /me/favorites/:annictWorkId: 本人の Annict トークンが拒否されたら annict_token_invalid で 401", async () => {
      const UNCACHED = 67892;
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response("Unauthorized", { status: 401 }));

      const app = buildApp();
      const res = await app.request(
        `/me/favorites/${UNCACHED}`,
        { method: "POST", headers: { "X-Annict-Token": "tok_invalid" } },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code?: string }>();
      expect(body.code).toBe("annict_token_invalid");
      fetchMock.mockRestore();
    });

    it("POST /me/favorites/:annictWorkId: 未キャッシュ作品で searchWorks も空なら 404", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(
          new Response(
            JSON.stringify({ data: { searchWorks: { nodes: [] } } }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );

      const app = buildApp();
      const res = await app.request(
        "/me/favorites/99999",
        { method: "POST", headers: { "X-Annict-Token": "tok_test" } },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(404);
      fetchMock.mockRestore();
    });

    it("POST /me/favorites/:annictWorkId: 不正な作品IDは 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/favorites/abc",
        { method: "POST" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(400);
    });

    it("POST /me/favorites/:annictWorkId: 新規追加時に活動（favorite_added）を記録する", async () => {
      const app = buildApp();
      const res = await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(201);

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.userId).toBe(USER_ID);
      expect(rows[0]?.type).toBe("favorite_added");
      expect(rows[0]?.annictWorkId).toBe(ANNICT_WORK_ID);
    });

    it("POST /me/favorites/:annictWorkId: 冪等な再追加では活動を重複記録しない", async () => {
      const app = buildApp();
      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );
      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(1);
    });

    it("POST /me/favorites/:annictWorkId: 解除してから追加し直すと新しい活動として記録される", async () => {
      const app = buildApp();
      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );
      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );
      await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(2);
    });

    it("POST /me/favorites/:annictWorkId: users 未登録ユーザーでも自動プロビジョニングされ追加できる", async () => {
      const NEW_USER_ID = "user_testfav_new";
      vi.mocked(getAuth).mockReturnValue({
        userId: NEW_USER_ID,
      } as ReturnType<typeof getAuth>);

      const app = buildApp();
      const res = await app.request(
        `/me/favorites/${ANNICT_WORK_ID}`,
        { method: "POST" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(201);
      const body = await res.json<{ annictWorkId: number }>();
      expect(body.annictWorkId).toBe(ANNICT_WORK_ID);
    });
  });
});
