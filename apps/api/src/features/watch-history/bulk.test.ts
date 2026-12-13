import { WATCH_HISTORY_BULK_MAX_ENTRIES } from "@animeishi/shared";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { watchHistory } from "@api/features/watch-history";
import { users, annictWorks } from "@api/db/schema";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

const failUpsertIds = new Set<number>();
vi.mock("@api/features/watch-history/repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@api/features/watch-history/repository")
    >();
  return {
    ...mod,
    watchHistoryRepository: (
      db: Parameters<typeof mod.watchHistoryRepository>[0],
      uid: string,
    ) => {
      const repo = mod.watchHistoryRepository(db, uid);
      return {
        ...repo,
        upsertWatchHistory: (
          annictWorkId: number,
          values: Parameters<typeof repo.upsertWatchHistory>[1],
        ) =>
          failUpsertIds.has(annictWorkId)
            ? Promise.reject(new Error("D1 write failed"))
            : repo.upsertWatchHistory(annictWorkId, values),
      };
    },
  };
});

import { getAuth } from "@clerk/hono";

const USER_ID = "user_testbulk01";
const ANNICT_HEADER = { "X-Annict-Token": "tok_test" };
const JSON_HEADERS = { "Content-Type": "application/json", ...ANNICT_HEADER };

type TestEnv = {
  Bindings: {
    DB: D1Database;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
  };
  Variables: { clerkUserId: string };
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

function entry(annictWorkId: number) {
  return { annictWorkId, state: "WATCHED" };
}

function mockAnnictUpdate(
  opts: {
    failNodeIds?: string[];
    authFailAll?: boolean;
    authFailNodeIds?: string[];
    delayMs?: number;
    inflight?: { current: number; max: number };
    viewerStates?: Record<number, string>;
  } = {},
) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_input, init) => {
      if (opts.inflight) {
        opts.inflight.current++;
        opts.inflight.max = Math.max(opts.inflight.max, opts.inflight.current);
      }
      try {
        if (opts.delayMs) {
          await new Promise((r) => setTimeout(r, opts.delayMs));
        }
        return mockAnnictUpdateResponse(init, opts);
      } finally {
        if (opts.inflight) opts.inflight.current--;
      }
    });
}

function mockAnnictUpdateResponse(
  init: RequestInit | undefined,
  opts: {
    failNodeIds?: string[];
    authFailAll?: boolean;
    authFailNodeIds?: string[];
    viewerStates?: Record<number, string>;
  },
) {
  const body = JSON.parse((init?.body as string) ?? "{}");
  const query: string = body.query ?? "";
  if (query.includes("updateStatus")) {
    if (
      opts.authFailAll ||
      opts.authFailNodeIds?.includes(body.variables?.workId)
    ) {
      return new Response("unauthorized", { status: 401 });
    }
    if (opts.failNodeIds?.includes(body.variables?.workId)) {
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
    const annictIds: number[] = body.variables?.annictIds ?? [];
    return new Response(
      JSON.stringify({
        data: {
          searchWorks: {
            nodes: annictIds.map((annictId) => ({
              id: `Work-${annictId}`,
              annictId,
              malAnimeId: null,
              title: `作品${annictId}`,
              titleKana: null,
              titleEn: null,
              seasonName: null,
              seasonYear: null,
              viewerStatusState: opts.viewerStates?.[annictId] ?? null,
              image: { recommendedImageUrl: null },
            })),
          },
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return new Response(JSON.stringify({ data: {} }), { status: 200 });
}

type BulkBody = {
  results: { annictWorkId: number; ok: boolean; error?: string }[];
  aborted: boolean;
  elapsedMs: number;
};

describe("POST /me/watch-histories/bulk", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    vi.restoreAllMocks();
    await db.insert(users).values({
      id: USER_ID,
      username: "テストユーザー",
      isPublic: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    failUpsertIds.clear();
  });

  it("認証なしは 401", async () => {
    vi.mocked(getAuth).mockReturnValue(
      null as unknown as ReturnType<typeof getAuth>,
    );
    const res = await buildApp().request(
      "/me/watch-histories/bulk",
      { method: "POST", headers: JSON_HEADERS, body: "{}" },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(401);
  });

  describe("認証あり", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue({
        userId: USER_ID,
      } as ReturnType<typeof getAuth>);
    });

    it("X-Annict-Token が無ければ 401", async () => {
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entries: [entry(1)] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(401);
    });

    it("全件成功: Annict へ updateStatus し D1 に作品メタと履歴を書く", async () => {
      const fetchMock = mockAnnictUpdate();
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [entry(1), entry(2)] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.aborted).toBe(false);
      expect(body.results).toEqual([
        { annictWorkId: 1, ok: true },
        { annictWorkId: 2, ok: true },
      ]);

      const histories = await db.query.watchHistory.findMany({
        where: (t, { eq }) => eq(t.userId, USER_ID),
      });
      expect(
        histories.map((h) => h.annictWorkId).toSorted((a, b) => a - b),
      ).toEqual([1, 2]);
      expect(histories[0]?.state).toBe("WATCHED");

      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, 1),
      });
      expect(cached?.nodeId).toBe("Work-1");

      const updateVars = fetchMock.mock.calls
        .map((c) => JSON.parse((c[1] as RequestInit).body as string))
        .filter((b) => (b.query as string).includes("updateStatus"))
        .map((b) => b.variables.workId);
      expect(
        updateVars.toSorted((a: string, b: string) => a.localeCompare(b)),
      ).toEqual(["Work-1", "Work-2"]);
    });

    it("1 件だけ失敗しても他は登録され、D1 には成功分だけ残る", async () => {
      mockAnnictUpdate({ failNodeIds: ["Work-2"] });
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [entry(1), entry(2), entry(3)] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results[0]?.ok).toBe(true);
      expect(body.results[1]).toEqual({
        annictWorkId: 2,
        ok: false,
        error: "annict_upstream",
      });
      expect(body.results[2]?.ok).toBe(true);

      const histories = await db.query.watchHistory.findMany({
        where: (t, { eq }) => eq(t.userId, USER_ID),
      });
      expect(
        histories.map((h) => h.annictWorkId).toSorted((a, b) => a - b),
      ).toEqual([1, 3]);
    });

    it("Annict 401 で打ち切り、未着手の残りは aborted として返す", async () => {
      mockAnnictUpdate({ authFailAll: true });
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            entries: [1, 2, 3].map(entry),
          }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.aborted).toBe(true);
      expect(
        body.results.every(
          (r) =>
            r.ok === false &&
            (r.error === "annict_token_invalid" || r.error === "aborted"),
        ),
      ).toBe(true);
      expect(body.results.some((r) => r.error === "aborted")).toBe(true);
      expect(body.results.some((r) => r.error === "annict_token_invalid")).toBe(
        true,
      );
      expect(body.results.map((r) => r.annictWorkId)).toEqual([1, 2, 3]);
    });

    it("entries は同時実行数を制限して並列に処理する", async () => {
      const inflight = { current: 0, max: 0 };
      mockAnnictUpdate({ delayMs: 10, inflight });
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [1, 2, 3].map(entry) }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results.every((r) => r.ok)).toBe(true);
      expect(inflight.max).toBeGreaterThanOrEqual(2);
      expect(typeof body.elapsedMs).toBe("number");
    });

    it("nodeId はキャッシュ → searchWorks の順でサーバー側解決する", async () => {
      await db.insert(annictWorks).values({
        annictWorkId: 5,
        nodeId: "Work-cached",
        title: "キャッシュ済み",
        updatedAt: new Date(),
      });
      const fetchMock = mockAnnictUpdate();
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [entry(5), entry(6)] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);

      const calls = fetchMock.mock.calls.map((c) =>
        JSON.parse((c[1] as RequestInit).body as string),
      );
      const updateWorkIds = calls
        .filter((b) => (b.query as string).includes("updateStatus"))
        .map((b) => b.variables.workId)
        .toSorted((a: string, b: string) => a.localeCompare(b));
      expect(updateWorkIds).toEqual(["Work-6", "Work-cached"]);
      const searchedIds = calls
        .filter((b) => (b.query as string).includes("SearchWorkNodeId"))
        .flatMap((b) => b.variables.annictIds as number[]);
      expect(searchedIds).toEqual([6]);
    });

    it("クライアント提供の nodeId / メタは無視する（共有キャッシュ汚染対策）", async () => {
      const fetchMock = mockAnnictUpdate();
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            entries: [
              {
                annictWorkId: 7,
                state: "WATCHED",
                nodeId: "Work-evil",
                work: { title: "改ざんタイトル" },
              },
            ],
          }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);

      const calls = fetchMock.mock.calls.map((c) =>
        JSON.parse((c[1] as RequestInit).body as string),
      );
      const updateWorkIds = calls
        .filter((b) => (b.query as string).includes("updateStatus"))
        .map((b) => b.variables.workId);
      expect(updateWorkIds).toEqual(["Work-7"]);

      const cached = await db.query.annictWorks.findFirst({
        where: (t, { eq }) => eq(t.annictWorkId, 7),
      });
      expect(cached?.title).toBe("作品7");
    });

    it("同一作品の重複エントリは最後の状態だけを適用する", async () => {
      const fetchMock = mockAnnictUpdate();
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            entries: [
              { annictWorkId: 1, state: "WATCHING" },
              { annictWorkId: 1, state: "WATCHED" },
              { annictWorkId: 2, state: "WATCHED" },
            ],
          }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results).toEqual([
        { annictWorkId: 1, ok: true },
        { annictWorkId: 1, ok: true },
        { annictWorkId: 2, ok: true },
      ]);

      const updateVars = fetchMock.mock.calls
        .map((c) => JSON.parse((c[1] as RequestInit).body as string))
        .filter((b) => (b.query as string).includes("updateStatus"))
        .map((b) => b.variables);
      expect(
        updateVars.filter((v) => v.workId === "Work-1").map((v) => v.state),
      ).toEqual(["WATCHED"]);

      const history = await db.query.watchHistory.findFirst({
        where: (t, { eq, and }) =>
          and(eq(t.userId, USER_ID), eq(t.annictWorkId, 1)),
      });
      expect(history?.state).toBe("WATCHED");
    });

    it("D1 書き込み等の想定外の失敗も per-item で返し、他作品の登録は続く", async () => {
      failUpsertIds.add(2);
      mockAnnictUpdate();
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [entry(1), entry(2), entry(3)] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results).toEqual([
        { annictWorkId: 1, ok: true },
        { annictWorkId: 2, ok: false, error: "internal_error" },
        { annictWorkId: 3, ok: true },
      ]);
    });

    it("Annict が視聴済・一時停止・断念の作品は updateStatus せず state_protected を返す", async () => {
      const fetchMock = mockAnnictUpdate({
        viewerStates: { 1: "WATCHED", 2: "ON_HOLD", 3: "STOP_WATCHING" },
      });
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            entries: [
              { annictWorkId: 1, state: "WATCHING" },
              { annictWorkId: 2, state: "WATCHED" },
              { annictWorkId: 3, state: "WATCHING" },
            ],
          }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results).toEqual([
        { annictWorkId: 1, ok: false, error: "state_protected" },
        { annictWorkId: 2, ok: false, error: "state_protected" },
        { annictWorkId: 3, ok: false, error: "state_protected" },
      ]);

      const updateCalls = fetchMock.mock.calls.filter((c) =>
        (
          JSON.parse((c[1] as RequestInit).body as string).query as string
        ).includes("updateStatus"),
      );
      expect(updateCalls).toEqual([]);
      const histories = await db.query.watchHistory.findMany({
        where: (t, { eq }) => eq(t.userId, USER_ID),
      });
      expect(histories).toEqual([]);
    });

    it("視聴中→視聴済（前進）と視聴予定は従来どおり登録できる", async () => {
      mockAnnictUpdate({
        viewerStates: { 1: "WATCHING", 2: "WANNA_WATCH" },
      });
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            entries: [
              { annictWorkId: 1, state: "WATCHED" },
              { annictWorkId: 2, state: "WATCHING" },
            ],
          }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results).toEqual([
        { annictWorkId: 1, ok: true },
        { annictWorkId: 2, ok: true },
      ]);
      const histories = await db.query.watchHistory.findMany({
        where: (t, { eq }) => eq(t.userId, USER_ID),
      });
      expect(
        histories
          .map((h) => `${h.annictWorkId}:${h.state}`)
          .toSorted((a, b) => a.localeCompare(b)),
      ).toEqual(["1:WATCHED", "2:WATCHING"]);
    });

    it("Annict で既に同じステータスなら updateStatus を投げず ok を返す", async () => {
      const fetchMock = mockAnnictUpdate({
        viewerStates: { 1: "WATCHED" },
      });
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [entry(1)] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<BulkBody>();
      expect(body.results).toEqual([{ annictWorkId: 1, ok: true }]);

      const updateCalls = fetchMock.mock.calls.filter((c) =>
        (
          JSON.parse((c[1] as RequestInit).body as string).query as string
        ).includes("updateStatus"),
      );
      expect(updateCalls).toEqual([]);
    });

    it("entries が空配列なら 400", async () => {
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ entries: [] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
    });

    it("上限（WATCH_HISTORY_BULK_MAX_ENTRIES）を超える entries は 400", async () => {
      const res = await buildApp().request(
        "/me/watch-histories/bulk",
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            entries: Array.from(
              { length: WATCH_HISTORY_BULK_MAX_ENTRIES + 1 },
              (_, i) => entry(i + 1),
            ),
          }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
    });
  });
});
