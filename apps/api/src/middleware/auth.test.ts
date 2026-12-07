import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { ClerkAPIResponseError } from "@clerk/backend/errors";
import { eq } from "drizzle-orm";
import { setupTestDb } from "../test-utils/setup-db";
import { applyApiErrorHandling } from "../test-utils/apiApp";
import { requireAuth, optionalAuth } from "@/middleware/auth";
import { deletedUsers, users } from "@/db/schema";

// clerkMiddleware に渡した options を捕捉するため、呼び出し引数を記録する。
const clerkMiddlewareArgs = vi.hoisted(() => ({
  calls: [] as Record<string, unknown>[],
  // 本番 @clerk/hono の挙動を再現するためのモード。
  // "next"    : clerk をセットして next を呼ぶ（通常経路）
  // "handshake": next を呼ばず Response を返す（clerkAuth 未設定になる）
  // "throw"   : authenticateRequest 相当の例外を投げる
  behavior: "next" as "next" | "handshake" | "throw",
}));
const clerkUsers = vi.hoisted(() => ({
  getUser: vi.fn(),
}));

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: (options: Record<string, unknown>) => {
    clerkMiddlewareArgs.calls.push(options);
    return async (
      c: { set: (key: string, value: unknown) => void },
      next: () => Promise<void>,
    ) => {
      if (clerkMiddlewareArgs.behavior === "handshake") {
        // 本番同様、next を呼ばず handshake のリダイレクト応答を返す。
        return new Response(null, { status: 307 });
      }
      if (clerkMiddlewareArgs.behavior === "throw") {
        throw new Error("Clerk: authenticateRequest failed");
      }
      c.set("clerk", { users: clerkUsers });
      await next();
    };
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_mw001";

type TestEnv = {
  Bindings: {
    DB: D1Database;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
    CLERK_AUTHORIZED_PARTIES?: string;
  };
  Variables: {
    clerkUserId?: string;
  };
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.use("/protected/*", requireAuth);
  app.get("/protected/ping", (c) => c.json({ ok: true }));
  app.use("/public/*", optionalAuth);
  app.get("/public/ping", (c) =>
    c.json({ viewer: c.get("clerkUserId") ?? null }),
  );
  return app;
}

const testBindings = (extra: Record<string, string> = {}) => ({
  DB: env.DB,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
  ...extra,
});

function signInAs(
  userId: string | null,
  sessionClaims?: { iat?: number; azp?: string },
) {
  vi.mocked(getAuth).mockReturnValue(
    (userId
      ? { userId, sessionClaims: sessionClaims ?? null }
      : null) as ReturnType<typeof getAuth>,
  );
}

describe("認証ミドルウェア", () => {
  beforeEach(async () => {
    await setupTestDb(env.DB);
    clerkMiddlewareArgs.calls.length = 0;
    clerkMiddlewareArgs.behavior = "next";
    vi.mocked(getAuth).mockReset();
    clerkUsers.getUser.mockReset();
    clerkUsers.getUser.mockResolvedValue({
      username: null,
      firstName: null,
      lastName: null,
    });
  });

  describe("authorizedParties（azp 検証）", () => {
    it("CLERK_AUTHORIZED_PARTIES を指定しても clerkMiddleware には authorizedParties を渡さない", async () => {
      signInAs(USER_ID);
      const app = buildApp();
      await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings({
          CLERK_AUTHORIZED_PARTIES:
            "https://animeishi.uomi.dev, https://animeishi-web-production.uozumi05.workers.dev",
        }),
      );

      expect(clerkMiddlewareArgs.calls).toHaveLength(1);
      expect(clerkMiddlewareArgs.calls[0]?.authorizedParties).toBeUndefined();
    });

    it("optionalAuth の clerkMiddleware にも authorizedParties を渡さない", async () => {
      signInAs(null);
      const app = buildApp();
      await app.request(
        "/public/ping",
        {
          method: "GET",
          // optionalAuth は Bearer トークンが無いと Clerk を呼ばないため
          // このテストでは認証ヘッダを付けて middleware まで到達させる。
          headers: { Authorization: "Bearer test-token" },
        },
        testBindings({
          CLERK_AUTHORIZED_PARTIES: "https://animeishi.uomi.dev",
        }),
      );

      expect(clerkMiddlewareArgs.calls[0]?.authorizedParties).toBeUndefined();
    });

    it("CLERK_AUTHORIZED_PARTIES 未設定なら許可リスト外の azp でも検証を通過する", async () => {
      signInAs(USER_ID, { azp: "https://evil.example.com" });
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(200);
    });
  });

  describe("azp クレームの照合", () => {
    const bindingsWithAuthorizedParties = () =>
      testBindings({
        CLERK_AUTHORIZED_PARTIES:
          "https://animeishi.uomi.dev, https://animeishi-web-production.uozumi05.workers.dev",
      });

    it("azp クレームの無いトークンは authorizedParties 指定でも検証を通過する", async () => {
      signInAs(USER_ID);
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        bindingsWithAuthorizedParties(),
      );

      expect(res.status).toBe(200);
    });

    it("requireAuth はカンマ区切りの許可リストに含まれる azp を通過させる", async () => {
      signInAs(USER_ID, {
        azp: "https://animeishi-web-production.uozumi05.workers.dev",
      });
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        bindingsWithAuthorizedParties(),
      );

      expect(res.status).toBe(200);
    });

    it("requireAuth は許可リストに含まれない azp を 401 にする", async () => {
      signInAs(USER_ID, { azp: "https://evil.example.com" });
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        bindingsWithAuthorizedParties(),
      );

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        error: "Unauthorized",
        code: "unauthorized",
      });
    });

    it("optionalAuth は azp の無いトークンを認証済みとして通過させる", async () => {
      signInAs(USER_ID);
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer test-token" },
        },
        bindingsWithAuthorizedParties(),
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: USER_ID });
    });

    it("optionalAuth は許可リストに含まれる azp を認証済みとして通過させる", async () => {
      signInAs(USER_ID, { azp: "https://animeishi.uomi.dev" });
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer test-token" },
        },
        bindingsWithAuthorizedParties(),
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: USER_ID });
    });

    it("optionalAuth は許可リストに含まれない azp を匿名として通過させる", async () => {
      signInAs(USER_ID, { azp: "https://evil.example.com" });
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer test-token" },
        },
        bindingsWithAuthorizedParties(),
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: null });
    });
  });

  describe("requireAuth", () => {
    it("同じリクエストで重ねて呼ばれても Clerk 検証は 1 回だけ走る（issue #710）", async () => {
      signInAs(USER_ID);
      const app = applyApiErrorHandling(new Hono<TestEnv>());
      app.use("/protected/*", requireAuth);
      app.use("/protected/*", requireAuth);
      app.get("/protected/ping", (c) => c.json({ ok: true }));

      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(200);
      expect(clerkMiddlewareArgs.calls).toHaveLength(1);
    });

    function buildOptionalThenRequireApp() {
      const app = applyApiErrorHandling(new Hono<TestEnv>());
      app.use("/protected/*", optionalAuth);
      app.use("/protected/*", requireAuth);
      app.get("/protected/ping", (c) => c.json({ ok: true }));
      return app;
    }

    it("optionalAuth の後でも requireAuth の本体が走り、users 行をプロビジョニングする（issue #710）", async () => {
      const db = await setupTestDb(env.DB);
      signInAs(USER_ID);

      const res = await buildOptionalThenRequireApp().request(
        "/protected/ping",
        { method: "GET", headers: { Authorization: "Bearer test-token" } },
        testBindings(),
      );

      expect(res.status).toBe(200);
      expect(clerkMiddlewareArgs.calls).toHaveLength(2);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(1);
    });

    it("optionalAuth の後でも requireAuth が削除済みユーザーの JWT を 401 にする（issue #710）", async () => {
      const db = await setupTestDb(env.DB);
      const deletedAt = new Date();
      await db.insert(deletedUsers).values({ userId: USER_ID, deletedAt });
      signInAs(USER_ID, { iat: Math.floor(deletedAt.getTime() / 1000) - 60 });

      const res = await buildOptionalThenRequireApp().request(
        "/protected/ping",
        { method: "GET", headers: { Authorization: "Bearer test-token" } },
        testBindings(),
      );

      expect(res.status).toBe(401);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(0);
    });

    it("clerkMiddleware が handshake 応答を返したら 401 を返す", async () => {
      // Accept: text/html のドキュメント取得などで Clerk が handshake を
      // 返すと auth が未設定のままになる。以前は getAuth が throw して
      // 500 になっていた（issue #154）。
      clerkMiddlewareArgs.behavior = "handshake";
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );
      expect(res.status).toBe(401);
    });

    it("clerkMiddleware が例外を投げても 401 を返す", async () => {
      clerkMiddlewareArgs.behavior = "throw";
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer invalid-token" },
        },
        testBindings(),
      );
      expect(res.status).toBe(401);
    });

    it("getAuth が例外を投げても 401 を返す", async () => {
      vi.mocked(getAuth).mockImplementation(() => {
        throw new Error(
          "Clerk: getAuth() called without clerkMiddleware() being applied.",
        );
      });
      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer invalid-token" },
        },
        testBindings(),
      );
      expect(res.status).toBe(401);
    });
  });

  describe("削除済みユーザー（issue #144）", () => {
    let db: Awaited<ReturnType<typeof setupTestDb>>;

    beforeEach(async () => {
      db = await setupTestDb(env.DB);
    });

    it("削除前に発行された JWT（iat <= deleted_at）は 401 で users 行が再作成されない", async () => {
      const deletedAt = new Date();
      await db.insert(deletedUsers).values({ userId: USER_ID, deletedAt });
      // 削除前に発行された短命 JWT がまだ有効な状態を再現する。
      signInAs(USER_ID, { iat: Math.floor(deletedAt.getTime() / 1000) - 60 });

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(401);
      // users 行は再作成されず、tombstone も残ったままであること。
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(deletedUsers)
          .where(eq(deletedUsers.userId, USER_ID)),
      ).toHaveLength(1);
    });

    it("iat を持たないトークンは削除済み扱いで 401 を返す", async () => {
      await db
        .insert(deletedUsers)
        .values({ userId: USER_ID, deletedAt: new Date() });
      signInAs(USER_ID); // sessionClaims なし = iat 不明

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(401);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(0);
    });

    it("削除後に発行された JWT（iat > deleted_at）は tombstone を解除して通す", async () => {
      // Clerk deleteUser が失敗したケース: D1 側は削除済みだが Clerk 側では
      // ユーザーが生存しており、削除時刻より新しいトークンを持っている。
      const deletedAt = new Date(Date.now() - 60_000);
      await db.insert(deletedUsers).values({ userId: USER_ID, deletedAt });
      // iat は秒・deleted_at はミリ秒。切り捨て誤差を避けるため明示的に
      // 削除時刻より後の値にする。
      signInAs(USER_ID, {
        iat: Math.floor(deletedAt.getTime() / 1000) + 60,
      });

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(200);
      // tombstone が解除され、通常どおり users 行が再プロビジョニングされる。
      expect(
        await db
          .select()
          .from(deletedUsers)
          .where(eq(deletedUsers.userId, USER_ID)),
      ).toHaveLength(0);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(1);
    });

    it("deleted_at 直後に発行されたトークンは自己修復せず 401（削除中トークン対策）", async () => {
      // tombstone 書込〜Clerk 削除完了の間に発行されたトークンを再現。
      // iat は削除時刻より新しいが猶予内なので、getUser の結果に関わらず
      // tombstone は解除しない。
      const deletedAt = new Date();
      await db.insert(deletedUsers).values({ userId: USER_ID, deletedAt });
      signInAs(USER_ID, {
        iat: Math.floor(deletedAt.getTime() / 1000) + 2,
      });

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(401);
      // 生存確認（getUser）自体が呼ばれない = iat だけでは修復しない
      expect(clerkUsers.getUser).not.toHaveBeenCalled();
      expect(
        await db
          .select()
          .from(deletedUsers)
          .where(eq(deletedUsers.userId, USER_ID)),
      ).toHaveLength(1);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(0);
    });

    it("iat > deleted_at でも Clerk getUser が 404 なら tombstone を残して 401", async () => {
      // tombstone 書込〜Clerk 削除完了の間に発行されたトークンを再現。
      // iat は新しいが Clerk 側では既に削除済み → 自己修復しない。
      const deletedAt = new Date(Date.now() - 60_000);
      await db.insert(deletedUsers).values({ userId: USER_ID, deletedAt });
      clerkUsers.getUser.mockRejectedValue(
        new ClerkAPIResponseError("not found", {
          data: [],
          status: 404,
          clerkTraceId: "trace_test",
        }),
      );
      signInAs(USER_ID, {
        iat: Math.floor(deletedAt.getTime() / 1000) + 60,
      });

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(401);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(deletedUsers)
          .where(eq(deletedUsers.userId, USER_ID)),
      ).toHaveLength(1);
    });

    it("iat > deleted_at で Clerk getUser が一時障害でも tombstone を残して 401", async () => {
      // 生存確認が取れない限り tombstone は消さない（fail closed）。
      const deletedAt = new Date(Date.now() - 60_000);
      await db.insert(deletedUsers).values({ userId: USER_ID, deletedAt });
      clerkUsers.getUser.mockRejectedValue(
        new ClerkAPIResponseError("unavailable", {
          data: [],
          status: 500,
          clerkTraceId: "trace_test",
        }),
      );
      signInAs(USER_ID, {
        iat: Math.floor(deletedAt.getTime() / 1000) + 60,
      });

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(401);
      expect(
        await db
          .select()
          .from(deletedUsers)
          .where(eq(deletedUsers.userId, USER_ID)),
      ).toHaveLength(1);
    });

    it("users 行が無く Clerk getUser が 404 を返す場合も 401 で再作成しない", async () => {
      // tombstone を伴わない削除（運用での手動削除など）でも、Clerk 側の
      // 404 を根拠にプロビジョニングを中止する。
      clerkUsers.getUser.mockRejectedValue(
        new ClerkAPIResponseError("not found", {
          data: [],
          status: 404,
          clerkTraceId: "trace_test",
        }),
      );
      signInAs(USER_ID);

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(401);
      expect(
        await db.select().from(users).where(eq(users.id, USER_ID)),
      ).toHaveLength(0);
    });

    it("Clerk getUser が 404 以外で失敗しても従来どおりプロビジョニングする", async () => {
      // 一時的な障害（ネットワーク・5xx）はプロビジョニングを止めず、
      // userId を表示名にフォールバックして作成する。
      clerkUsers.getUser.mockRejectedValue(
        new ClerkAPIResponseError("unavailable", {
          data: [],
          status: 500,
          clerkTraceId: "trace_test",
        }),
      );
      signInAs(USER_ID);

      const app = buildApp();
      const res = await app.request(
        "/protected/ping",
        { method: "GET" },
        testBindings(),
      );

      expect(res.status).toBe(200);
      const created = await db
        .select()
        .from(users)
        .where(eq(users.id, USER_ID));
      expect(created).toHaveLength(1);
      expect(created[0]?.username).toBe(USER_ID);
    });
  });

  describe("optionalAuth", () => {
    it("同じリクエストで重ねて呼ばれても Clerk 検証は 1 回だけ走る（issue #710）", async () => {
      signInAs(USER_ID);
      const app = applyApiErrorHandling(new Hono<TestEnv>());
      app.use("/public/*", optionalAuth);
      app.use("/public/*", optionalAuth);
      app.get("/public/ping", (c) =>
        c.json({ viewer: c.get("clerkUserId") ?? null }),
      );

      const res = await app.request(
        "/public/ping",
        { method: "GET", headers: { Authorization: "Bearer test-token" } },
        testBindings(),
      );

      expect(await res.json()).toEqual({ viewer: USER_ID });
      expect(clerkMiddlewareArgs.calls).toHaveLength(1);
    });

    it("未認証でも匿名として通過する", async () => {
      signInAs(null);
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer test-token" },
        },
        testBindings({
          CLERK_AUTHORIZED_PARTIES: "https://animeishi.uomi.dev",
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: null });
    });

    it("Authorization ヘッダが無ければ Clerk を呼ばず匿名として通過する", async () => {
      // クローラーやブラウザのドキュメント取得は Bearer を持たない。
      // Clerk を呼ぶと handshake で getAuth が throw するため、
      // そもそも呼ばないことで防ぐ（issue #154）。
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        { method: "GET", headers: { Accept: "text/html" } },
        testBindings(),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: null });
      expect(clerkMiddlewareArgs.calls).toHaveLength(0);
    });

    it("clerkMiddleware が handshake 応答を返しても匿名として通過する", async () => {
      clerkMiddlewareArgs.behavior = "handshake";
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer test-token" },
        },
        testBindings(),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: null });
    });

    it("clerkMiddleware が例外を投げても匿名として通過する", async () => {
      clerkMiddlewareArgs.behavior = "throw";
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer invalid-token" },
        },
        testBindings(),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: null });
    });

    it("getAuth が例外を投げても匿名として通過する", async () => {
      vi.mocked(getAuth).mockImplementation(() => {
        throw new Error(
          "Clerk: getAuth() called without clerkMiddleware() being applied.",
        );
      });
      const app = buildApp();
      const res = await app.request(
        "/public/ping",
        {
          method: "GET",
          headers: { Authorization: "Bearer invalid-token" },
        },
        testBindings(),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ viewer: null });
    });
  });
});
