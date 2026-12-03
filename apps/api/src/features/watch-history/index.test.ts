import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { watchHistory } from "@/features/watch-history";
import {
  users,
  annictWorks,
  watchHistory as watchHistoryTable,
} from "@/db/schema";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_testwh001";
const ANNICT_WORK_ID = 12345;

// Annict GraphQL（global fetch）をモックする。
// GET /me/watch-histories は libraryEntries を read-through 全置換するため、
// Annict から返ってくる作品一覧をここで差し替える。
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

// PUT の Annict 通信（updateStatus / searchWorks）をモックする。
// updateStatus は成功レスポンス、searchWorks は引数 annictIds の作品 1 件を返す。
// resolveNode を渡すと、searchWorks（nodeId 解決フォールバック）の戻り値を制御できる。
function mockAnnictUpdate(
  opts: {
    nodeId?: string;
    // searchWorks が空（該当作品なし）を返すか
    searchEmpty?: boolean;
    // searchWorks は成功させつつ updateStatus だけ 5xx で失敗させるか
    // （searchWorks 解決後の更新失敗時にキャッシュが書き換わらないことの検証用）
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

// PUT / GET 共通の JSON + X-Annict-Token ヘッダ。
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

    // テスト用 annict_work・ユーザーを事前作成
    const now = new Date();
    await db.insert(users).values({
      id: USER_ID,
      username: "テストユーザー",
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });

    // 通常フローでは read-through 済みで nodeId がキャッシュに入っている前提。
    await db.insert(annictWorks).values({
      annictWorkId: ANNICT_WORK_ID,
      nodeId: "Work-12345",
      title: "テストアニメ",
      updatedAt: now,
    });
  });

  describe("認証なし", () => {
    it("GET /me/watch-histories: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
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

    it("GET /me/watch-histories: X-Annict-Token が無ければ 401", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_required");
    });

    it("GET /me/watch-histories: Annict ライブラリが空なら空配列", async () => {
      mockAnnictLibrary([]);
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<unknown[]>();
      expect(body).toEqual([]);
    });

    it("GET /me/watch-histories: Annict libraryEntries を read-through 全置換する", async () => {
      const app = buildApp();
      // 事前にローカルへ別状態を入れておく（全置換で上書きされることを確認）。
      // ここはキャッシュの初期状態を作るのが目的なので DB に直接入れる。
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: ANNICT_WORK_ID,
        state: "WATCHING",
        updatedAt: new Date(),
      });

      // Annict 側は別作品 + 別状態を返す
      const NEW_WORK = 67890;
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHED", title: "テストアニメ" },
        { annictId: NEW_WORK, state: "WANNA_WATCH", title: "新規アニメ" },
      ]);

      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<
        {
          annictWorkId: number;
          state: string;
        }[]
      >();
      expect(body).toHaveLength(2);
      expect(body.find((h) => h.annictWorkId === ANNICT_WORK_ID)?.state).toBe(
        "WATCHED",
      );
      expect(body.find((h) => h.annictWorkId === NEW_WORK)?.state).toBe(
        "WANNA_WATCH",
      );
    });

    it("GET /me/watch-histories: Annict の viewer が欠けても既存履歴を消さない", async () => {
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
        "/me/watch-histories",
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

    it("GET /me/watch-histories: 取得不能な作品を残して正常な作品を同期する", async () => {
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
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<
        {
          annictWorkId: number;
          state: string;
        }[]
      >();
      expect(body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            annictWorkId: ANNICT_WORK_ID,
            state: "WATCHED",
          }),
          expect.objectContaining({ annictWorkId: 67890, state: "WATCHING" }),
        ]),
      );
      expect(body).toHaveLength(2);
    });

    it("GET /me/watch-histories: 部分応答でも work が解決できたステータス解除は反映する", async () => {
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

      // ANNICT_WORK_ID は work が取れたうえ status が空（解除確定）。
      // MISSING_WORK_ID は work 自体が取得不能。部分応答なので削除を
      // 止めると解除が永久に反映されないため、確定した解除だけは消す。
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: null },
        { annictId: MISSING_WORK_ID, state: "WATCHED", workMissing: true },
      ]);

      const res = await buildApp().request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<
        {
          annictWorkId: number;
          state: string;
        }[]
      >();
      expect(body).toEqual([
        expect.objectContaining({
          annictWorkId: MISSING_WORK_ID,
          state: "WATCHED",
        }),
      ]);
    });

    it("GET /me/watch-histories: watchersCount をキャッシュして応答に載せる", async () => {
      // 視聴者数ソート（issue #345）の元データ。read-through で Annict の
      // watchersCount を annict_works に保存し、JOIN で応答へ載せる。
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHED", watchersCount: 1234 },
      ]);

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<
        {
          annictWorkId: number;
          watchersCount: number | null;
        }[]
      >();
      expect(body).toHaveLength(1);
      expect(body[0]?.watchersCount).toBe(1234);

      const row = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, ANNICT_WORK_ID),
      });
      expect(row?.watchersCount).toBe(1234);
    });

    it("GET /me/watch-histories: NO_STATE の作品は履歴に含めない", async () => {
      mockAnnictLibrary([
        { annictId: ANNICT_WORK_ID, state: "WATCHING" },
        { annictId: 67890, state: "NO_STATE", title: "未設定作品" },
      ]);

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ annictWorkId: number }[]>();
      expect(body).toHaveLength(1);
      expect(body[0]?.annictWorkId).toBe(ANNICT_WORK_ID);
    });

    it("GET /me/watch-histories: 外部補完は直接実行せず、cron の解決対象として未解決行を残す", async () => {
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
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      // 画像 placeholder の作品は作品メタだけ upsert され、imageSource 未解決の
      // まま残る。cron がこの行を拾って AniList / Jikan で解決する。
      const row = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, 888),
      });
      expect(row?.malAnimeId).toBe(5678);
      expect(row?.imageSource).toBeNull();
      // 外部補完 API は叩かない（Annict ライブラリ取得の 1 回のみ）
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("GET /me/watch-histories: Annict が 401 ならトークン無効として 401", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("unauthorized", { status: 401 }),
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_invalid");
    });

    it("GET /me/watch-histories: Annict が 5xx なら 502", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("server error", { status: 500 }),
      );

      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(502);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_upstream");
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

      // Annict updateStatus が Node ID と state を載せて呼ばれている。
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
      // read-through 前に初めて触れた作品（キャッシュに nodeId が無い）を模す。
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
      // searchWorks（Node ID 解決）と updateStatus の両方が呼ばれている。
      const queries = fetchMock.mock.calls.map(
        (call) =>
          JSON.parse((call[1] as RequestInit).body as string).query as string,
      );
      expect(queries.some((q) => q.includes("searchWorks"))).toBe(true);
      expect(queries.some((q) => q.includes("updateStatus"))).toBe(true);

      // 解決した nodeId がキャッシュへ保存される。
      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, 67890),
      });
      expect(cached?.nodeId).toBe("Work-67890");
    });

    it("PUT /me/watch-histories/:annictWorkId: searchWorks が空（作品なし）なら 404", async () => {
      mockAnnictUpdate({ searchEmpty: true });
      const app = buildApp();
      // キャッシュに無い annictWorkId へ更新 → searchWorks も空振り。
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
      // 既存キャッシュに WATCHING を入れておく。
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

      // Annict 更新が失敗したので state は WATCHING のまま。
      const row = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, ANNICT_WORK_ID)),
      });
      expect(row?.state).toBe("WATCHING");
    });

    it("PUT /me/watch-histories/:annictWorkId: searchWorks 解決後に更新失敗してもキャッシュを書き換えない", async () => {
      // read-through 前で nodeId 未取得の作品。searchWorks は成功するが
      // updateStatus が 5xx で失敗する → annict_works.nodeId も watch_history も
      // 書き換わってはいけない（「Annict 更新成功後にのみ同期」の不変条件）。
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

      // nodeId は null のまま（searchWorks で解決したが upsert していない）。
      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, UNCACHED),
      });
      expect(cached?.nodeId).toBeNull();

      // watch_history も作られていない。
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
      // 削除対象を直接キャッシュに用意する。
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

      // Annict updateStatus が NO_STATE で呼ばれている。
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

      // D1 の行が削除されている（Annict 側も NO_STATE のため、
      // 次回の read-through で復活しない）。
      const row = await db.query.watchHistory.findFirst({
        where: (t, { and, eq }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, ANNICT_WORK_ID)),
      });
      expect(row).toBeUndefined();
    });

    it("DELETE /me/watch-histories/:annictWorkId: nodeId 未取得なら searchWorks で解決して解除する", async () => {
      // read-through 前で nodeId 未取得の作品。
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

      // Annict 側が NO_STATE に戻っていないので D1 の行も残す
      // （「Annict 更新成功後にのみキャッシュ同期」の不変条件）。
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

    it("GET /me/watch-histories: read-through 同期では活動を記録しない", async () => {
      mockAnnictLibrary([{ annictId: ANNICT_WORK_ID, state: "WATCHED" }]);
      const app = buildApp();
      const res = await app.request(
        "/me/watch-histories",
        { method: "GET", headers: ANNICT_HEADER },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);

      const rows = await db.query.activities.findMany();
      expect(rows).toHaveLength(0);
    });
  });
});
