import { issueMeishiViewToken } from "../friends/qrExchangeToken";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { ClerkAPIResponseError } from "@clerk/backend/errors";
import { eq, inArray, or } from "drizzle-orm";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { avatar, me, meishiAssets } from "@api/features/me";
import {
  annictTokens,
  annictWorks,
  blocks,
  deletedUsers,
  deletionFeedbacks,
  feedbacks,
  episodeRecords,
  exchangeRecords,
  favorites,
  friends,
  friendNotes,
  friendThanks,
  reports,
  tierListItems,
  tierLists,
  userGenres,
  users,
  watchHistory,
  workLists,
} from "@api/db/schema";

const clerkUsers = vi.hoisted(() => ({
  getUser: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("@clerk/hono", () => ({
  clerkMiddleware:
    () =>
    async (
      c: { set: (key: string, value: unknown) => void },
      next: () => Promise<void>,
    ) => {
      c.set("clerk", { users: clerkUsers });
      await next();
    },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_testme001";

type TestEnv = {
  Bindings: {
    DB: D1Database;
    AVATARS: R2Bucket;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
  };
  Variables: {
    clerkUserId: string;
  };
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/me", avatar);
  app.route("/me", meishiAssets);
  app.route("/me", me);
  return app;
}

const testBindings = () => ({
  DB: env.DB,
  AVATARS: env.AVATARS,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
});

describe("GET /me/profile & PUT /me/profile", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    clerkUsers.getUser.mockReset();
    clerkUsers.deleteUser.mockReset();
    clerkUsers.getUser.mockResolvedValue({
      username: null,
      firstName: null,
      lastName: null,
    });
    clerkUsers.deleteUser.mockResolvedValue({});
  });

  describe("認証なし（Authorizationヘッダーなし）", () => {
    it("401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(401);
      const body = await res.json<{ error: string }>();
      expect(body.error).toBe("Unauthorized");
    });
  });

  describe("認証あり（正しいJWT）", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue({
        userId: USER_ID,
      } as ReturnType<typeof getAuth>);
    });

    it("GET /me/profile: 初回アクセスでも自動プロビジョニングされた最小プロフィールが返る", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "GET",
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ id: string; username: string }>();
      expect(body.id).toBe(USER_ID);
      expect(body.username).toBe(USER_ID);
    });

    it("PUT /me/profile: プロフィールを作成できる", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: "テストユーザー",
            bio: "自己紹介",
            isPublic: true,
          }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ username: string; bio: string }>();
      expect(body.username).toBe("テストユーザー");
      expect(body.bio).toBe("自己紹介");
    });

    it("PUT /me/profile: バリデーション失敗は理由別の code を返す", async () => {
      const app = buildApp();
      const put = (username: string) =>
        app.request(
          "/me/profile",
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username }),
          },
          {
            DB: env.DB,
            CLERK_SECRET_KEY: "test_secret",
            CLERK_PUBLISHABLE_KEY: "test_pub",
          },
        );

      const res = await put("名前!");
      expect(res.status).toBe(400);
      const body = await res.json<{ error: string; code: string }>();
      expect(body.code).toBe("username_invalid_chars");
      expect(body.error).toBe("Username contains invalid characters");

      const codeOf = async (username: string) => {
        const r = await put(username);
        const b = await r.json<{ code: string }>();
        return b.code;
      };
      expect(await codeOf("a")).toBe("username_too_short");
      expect(await codeOf("admin")).toBe("username_reserved");
    });

    it("PUT /me/profile: コメントの文字数超過は comment_too_long を返す", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bio: "あ".repeat(501) }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );
      expect(res.status).toBe(400);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("comment_too_long");
    });

    it("GET /me/profile: 作成後に取得できる", async () => {
      const now = new Date();
      await db.insert(users).values({
        id: USER_ID,
        username: "既存ユーザー",
        createdAt: now,
        updatedAt: now,
      });

      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "GET",
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ username: string; id: string }>();
      expect(body.id).toBe(USER_ID);
      expect(body.username).toBe("既存ユーザー");
    });

    describe("GET /me/profile: nowWatching", () => {
      async function insertEpisodeRecord(
        userId: string,
        record: {
          annictWorkId: number;
          annictEpisodeId: number;
          recordedAt: Date;
        },
      ) {
        await db.insert(episodeRecords).values({
          userId,
          annictWorkId: record.annictWorkId,
          annictEpisodeId: record.annictEpisodeId,
          source: "animeishi",
          recordedAt: record.recordedAt,
          createdAt: new Date(),
        });
      }

      const bindings = () => ({
        DB: env.DB,
        CLERK_SECRET_KEY: "test_secret",
        CLERK_PUBLISHABLE_KEY: "test_pub",
      });

      it("直近 24 時間以内の最新記録を返す", async () => {
        const now = new Date();
        await db.insert(users).values({
          id: USER_ID,
          username: "ユーザー",
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(annictWorks).values({
          annictWorkId: 3101,
          title: "いま見ている作品",
          updatedAt: now,
        });
        const recordedAt = new Date(
          Math.floor(Date.now() / 1000) * 1000 - 60 * 1000,
        );
        await insertEpisodeRecord(USER_ID, {
          annictWorkId: 3101,
          annictEpisodeId: 601,
          recordedAt,
        });

        const app = buildApp();
        const res = await app.request("/me/profile", {}, bindings());
        expect(res.status).toBe(200);
        const body = await res.json<{
          nowWatching: {
            annictWorkId: number;
            annictEpisodeId: number;
            title: string;
            hostedImageUrl: string | null;
            recordedAt: string;
          } | null;
        }>();
        expect(body.nowWatching?.annictWorkId).toBe(3101);
        expect(body.nowWatching?.annictEpisodeId).toBe(601);
        expect(body.nowWatching?.title).toBe("いま見ている作品");
        expect(body.nowWatching?.hostedImageUrl).toBe(
          "http://localhost/images/works/3101",
        );
        expect(body.nowWatching?.recordedAt).toBe(recordedAt.toISOString());
      });

      it("24 時間より古い記録しか無ければ null", async () => {
        const now = new Date();
        await db.insert(users).values({
          id: USER_ID,
          username: "ユーザー",
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(annictWorks).values({
          annictWorkId: 3101,
          title: "いま見ている作品",
          updatedAt: now,
        });
        await insertEpisodeRecord(USER_ID, {
          annictWorkId: 3101,
          annictEpisodeId: 601,
          recordedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        });

        const app = buildApp();
        const res = await app.request("/me/profile", {}, bindings());
        expect(res.status).toBe(200);
        const body = await res.json<{ nowWatching: unknown }>();
        expect(body.nowWatching).toBeNull();
      });
    });

    it("PUT /me/profile: プロフィールを更新できる", async () => {
      const now = new Date();
      await db.insert(users).values({
        id: USER_ID,
        username: "旧ユーザー名",
        createdAt: now,
        updatedAt: now,
      });

      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "新ユーザー名" }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ username: string }>();
      expect(body.username).toBe("新ユーザー名");
    });

    it("PUT /me/profile: プロフィールの更新では公開範囲を変えない", async () => {
      const now = new Date();
      await db.insert(users).values({
        id: USER_ID,
        username: "非公開ユーザー",
        basicVisibility: "friends",
        createdAt: now,
        updatedAt: now,
      });

      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bio: "自己紹介を更新" }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        username: string;
        bio: string | null;
        basicVisibility: string;
      }>();
      expect(body.bio).toBe("自己紹介を更新");
      expect(body.basicVisibility).toBe("friends");
    });

    describe("PUT /me/profile/visibility", () => {
      it("指定した公開範囲だけを更新し、他の公開範囲とプロフィール項目は変えない", async () => {
        const now = new Date();
        await db.insert(users).values({
          id: USER_ID,
          username: "表示名そのまま",
          bio: "自己紹介そのまま",
          favoriteQuote: "名セリフそのまま",
          profileImageUrl: "http://localhost/avatar.png",
          createdAt: now,
          updatedAt: now,
        });

        const app = buildApp();
        const res = await app.request(
          "/me/profile/visibility",
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              basicVisibility: "friends",
              watchHistoryVisibility: "private",
            }),
          },
          testBindings(),
        );

        expect(res.status).toBe(200);
        const body = await res.json<{
          username: string;
          bio: string | null;
          favoriteQuote: string | null;
          basicVisibility: string;
          meishiVisibility: string;
          achievementsVisibility: string;
          watchHistoryVisibility: string;
          oshiVisibility: string;
          profileImageUrl: string | null;
        }>();
        expect(body).toMatchObject({
          basicVisibility: "friends",
          meishiVisibility: "public",
          achievementsVisibility: "public",
          watchHistoryVisibility: "private",
          oshiVisibility: "public",
        });
        expect(body.username).toBe("表示名そのまま");
        expect(body.bio).toBe("自己紹介そのまま");
        expect(body.favoriteQuote).toBe("名セリフそのまま");
        expect(body.profileImageUrl).toBe("http://localhost/avatar.png");
      });

      it("基本情報を交換した相手だけから全体公開に戻せる", async () => {
        const now = new Date();
        await db.insert(users).values({
          id: USER_ID,
          username: "ユーザー",
          basicVisibility: "friends",
          createdAt: now,
          updatedAt: now,
        });

        const app = buildApp();
        const res = await app.request(
          "/me/profile/visibility",
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ basicVisibility: "public" }),
          },
          testBindings(),
        );

        expect(res.status).toBe(200);
        const body = await res.json<{ basicVisibility: string }>();
        expect(body.basicVisibility).toBe("public");
      });

      it.each([
        ["基本情報を非公開", { basicVisibility: "private" }],
        ["未知の値", { watchHistoryVisibility: "everyone" }],
        ["何も指定しない", {}],
      ])("%sは 400", async (_label, payload) => {
        const app = buildApp();
        const res = await app.request(
          "/me/profile/visibility",
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
          testBindings(),
        );

        expect(res.status).toBe(400);
      });
    });

    it("PUT /me/profile: 「@」を含むユーザー名で更新できる", async () => {
      const now = new Date();
      await db.insert(users).values({
        id: USER_ID,
        username: "kou050223@メイン垢",
        createdAt: now,
        updatedAt: now,
      });

      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: "kou050223@メイン垢",
            bio: "更新できた",
          }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ username: string; bio: string }>();
      expect(body.username).toBe("kou050223@メイン垢");
      expect(body.bio).toBe("更新できた");
    });

    it("PUT /me/profile: バリデーションエラー（username が空）は 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "" }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(400);
    });

    it("PUT /me/profile: selectedGenres を設定できる", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: "ジャンルユーザー",
            selectedGenres: ["アクション", "SF"],
          }),
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(200);
    });

    it("PUT /me/profile/avatar: WebP 画像をアップロードして profileImageUrl が更新される", async () => {
      const app = buildApp();
      const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00]);
      const res = await app.request(
        "/me/profile/avatar",
        {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: bytes,
        },
        testBindings(),
      );

      expect(res.status).toBe(200);
      const body = await res.json<{ profileImageUrl: string }>();
      expect(body.profileImageUrl).toContain("/me/profile/avatar/avatars/");
      expect(body.profileImageUrl).toContain(USER_ID);
      expect(body.profileImageUrl).toMatch(/\.webp$/);
    });

    it("PUT /me/profile/avatar: 非対応の Content-Type は 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile/avatar",
        {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: new Uint8Array([1, 2, 3]),
        },
        testBindings(),
      );

      expect(res.status).toBe(400);
    });

    it("PUT /me/profile/avatar: 空ボディは 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile/avatar",
        {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([]),
        },
        testBindings(),
      );

      expect(res.status).toBe(400);
    });

    it("アップロードした画像を GET /me/profile/avatar/* で配信できる（認証不要）", async () => {
      const app = buildApp();
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
      const putRes = await app.request(
        "/me/profile/avatar",
        {
          method: "PUT",
          headers: { "Content-Type": "image/png" },
          body: bytes,
        },
        testBindings(),
      );
      const { profileImageUrl } = await putRes.json<{
        profileImageUrl: string;
      }>();
      const path = new URL(profileImageUrl).pathname;

      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
      const getRes = await app.request(path, { method: "GET" }, testBindings());

      expect(getRes.status).toBe(200);
      expect(getRes.headers.get("content-type")).toContain("image/png");
      const buf = new Uint8Array(await getRes.arrayBuffer());
      expect(Array.from(buf)).toEqual(Array.from(bytes));
    });

    it("PUT /me/profile/avatar: 差し替え時に旧アバターが R2 から削除される", async () => {
      const app = buildApp();

      const first = await app.request(
        "/me/profile/avatar",
        {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([1, 2, 3]),
        },
        testBindings(),
      );
      const firstUrl = await first.json<{ profileImageUrl: string }>();
      const firstPath = new URL(firstUrl.profileImageUrl).pathname;

      await new Promise((r) => setTimeout(r, 5));

      const second = await app.request(
        "/me/profile/avatar",
        {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([4, 5, 6]),
        },
        testBindings(),
      );
      const secondUrl = await second.json<{ profileImageUrl: string }>();
      const secondPath = new URL(secondUrl.profileImageUrl).pathname;
      expect(secondPath).not.toBe(firstPath);

      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
      const oldRes = await app.request(
        firstPath,
        { method: "GET" },
        testBindings(),
      );
      expect(oldRes.status).toBe(404);

      const newRes = await app.request(
        secondPath,
        { method: "GET" },
        testBindings(),
      );
      expect(newRes.status).toBe(200);
    });

    it("公開スナップショットは固定キーを上書きし URL の版が変わる", async () => {
      const app = buildApp();
      const upload = () =>
        app.request(
          "/me/meishi-snapshot",
          {
            method: "POST",
            headers: { "Content-Type": "image/png" },
            body: new Uint8Array([
              0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
            ]),
          },
          testBindings(),
        );
      const first = await upload();
      const second = await upload();
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      const firstBody: unknown = await first.json();
      const secondBody: unknown = await second.json();
      const firstUrl = (firstBody as { url: string }).url;
      const secondUrl = (secondBody as { url: string }).url;
      expect(new URL(firstUrl).pathname).toBe(new URL(secondUrl).pathname);
      expect(firstUrl).not.toBe(secondUrl);
      expect(
        await env.AVATARS.head(`meishi-assets/${USER_ID}/public-snapshot.png`),
      ).not.toBeNull();
    });

    it("名刺が全体公開なら誰にでも、交換した相手だけなら署名付き URL にだけ配信し、非公開なら本人用の URL にだけ配信する", async () => {
      const app = buildApp();
      const bindings = { ...testBindings(), QR_TOKEN_SECRET: "test_qr_secret" };
      const key = `meishi-assets/${USER_ID}/public-snapshot.png`;
      await env.AVATARS.put(key, new Uint8Array([1]), {
        httpMetadata: { contentType: "image/png" },
      });
      await db.insert(users).values({
        id: USER_ID,
        username: "public",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const path = `/me/meishi-assets/${key}`;
      const get = (url: string) =>
        app.request(url, { method: "GET" }, bindings);
      const setMeishi = (meishiVisibility: "public" | "friends" | "private") =>
        db.update(users).set({ meishiVisibility }).where(eq(users.id, USER_ID));
      const token = await issueMeishiViewToken(
        "test_qr_secret",
        USER_ID,
        "friends",
      );
      const ownerToken = await issueMeishiViewToken(
        "test_qr_secret",
        USER_ID,
        "owner",
      );

      expect((await get(path)).status).toBe(200);

      await setMeishi("friends");
      expect((await get(path)).status).toBe(404);
      expect((await get(`${path}?t=${token}`)).status).toBe(200);
      const otherToken = await issueMeishiViewToken(
        "test_qr_secret",
        "user_other",
        "friends",
      );
      expect((await get(`${path}?t=${otherToken}`)).status).toBe(404);

      await setMeishi("private");
      expect((await get(`${path}?t=${token}`)).status).toBe(404);
      expect((await get(`${path}?t=${ownerToken}`)).status).toBe(200);
    });

    it("公開スナップショットは任意画像の200件上限に数えない", async () => {
      const app = buildApp();
      const countUserId = "user_testme_count";
      vi.mocked(getAuth).mockReturnValue({ userId: countUserId } as ReturnType<
        typeof getAuth
      >);
      await Promise.all(
        Array.from({ length: 199 }, (_, i) =>
          env.AVATARS.put(
            `meishi-assets/${countUserId}/count-${i}.webp`,
            new Uint8Array([1]),
          ),
        ),
      );
      await env.AVATARS.put(
        `meishi-assets/${countUserId}/public-snapshot.png`,
        new Uint8Array([1]),
      );
      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([1]),
        },
        testBindings(),
      );
      expect(res.status).toBe(201);
    });

    it("公開スナップショットは PNG シグネチャでない本文を保存しない", async () => {
      const app = buildApp();
      const key = `meishi-assets/${USER_ID}/public-snapshot.png`;
      await env.AVATARS.put(key, new Uint8Array([9]), {
        httpMetadata: { contentType: "image/png" },
      });
      const res = await app.request(
        "/me/meishi-snapshot",
        {
          method: "POST",
          headers: { "Content-Type": "image/png" },
          body: new TextEncoder().encode("<html>not a png</html>"),
        },
        testBindings(),
      );
      expect(res.status).toBe(400);
      const stored = await env.AVATARS.get(key);
      expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(
        new Uint8Array([9]),
      );
    });

    it("公開スナップショットは Content-Length が上限超なら本文を読まず拒否する", async () => {
      const res = await buildApp().request(
        "/me/meishi-snapshot",
        {
          method: "POST",
          headers: {
            "Content-Type": "image/png",
            "Content-Length": String(5 * 1024 * 1024 + 1),
          },
          body: new Uint8Array([1]),
        },
        testBindings(),
      );
      expect(res.status).toBe(400);
    });

    it("公開スナップショットは Content-Length がなくても上限で読み取りを止める", async () => {
      const res = await buildApp().request(
        "/me/meishi-snapshot",
        {
          method: "POST",
          headers: { "Content-Type": "image/png" },
          body: new Uint8Array(5 * 1024 * 1024 + 1),
        },
        testBindings(),
      );
      expect(res.status).toBe(400);
    });

    it("POST /me/meishi-assets: 画像をアップロードして配信 URL が返る（GET は認証不要）", async () => {
      const app = buildApp();
      const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00]);
      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: bytes,
        },
        testBindings(),
      );

      expect(res.status).toBe(201);
      const body = await res.json<{ url: string }>();
      const url = new URL(body.url);
      expect(url.pathname).toContain(
        `/me/meishi-assets/meishi-assets/${USER_ID}/`,
      );
      expect(url.pathname).toMatch(/\.webp$/);
      expect(url.search).toBe("");

      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
      const getRes = await app.request(
        url.pathname,
        { method: "GET" },
        testBindings(),
      );
      expect(getRes.status).toBe(200);
      expect(getRes.headers.get("content-type")).toContain("image/webp");
      const buf = new Uint8Array(await getRes.arrayBuffer());
      expect(Array.from(buf)).toEqual(Array.from(bytes));
    });

    it("POST /me/meishi-assets: 非対応の Content-Type は 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "application/pdf" },
          body: new Uint8Array([1, 2, 3]),
        },
        testBindings(),
      );

      expect(res.status).toBe(400);
    });

    it("POST /me/meishi-assets: 空ボディは 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([]),
        },
        testBindings(),
      );

      expect(res.status).toBe(400);
    });

    it("POST /me/meishi-assets: 500KB 超は 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "image/png" },
          body: new Uint8Array(500 * 1024 + 1),
        },
        testBindings(),
      );

      expect(res.status).toBe(400);
    });

    it("POST /me/meishi-assets: ユーザーの既存アセットが 200 件超なら 400", async () => {
      const app = buildApp();
      await Promise.all(
        Array.from({ length: 201 }, (_, i) =>
          env.AVATARS.put(
            `meishi-assets/${USER_ID}/fill-${i}.webp`,
            new Uint8Array([i % 256]),
          ),
        ),
      );

      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([1, 2, 3]),
        },
        testBindings(),
      );

      expect(res.status).toBe(400);
    });

    it("POST /me/meishi-assets: 認証なしは 401", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
      const app = buildApp();
      const res = await app.request(
        "/me/meishi-assets",
        {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([1, 2, 3]),
        },
        testBindings(),
      );

      expect(res.status).toBe(401);
    });
  });

  describe("GET /me/profile/avatar/*（存在しないキー）", () => {
    it("404 を返す", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/profile/avatar/avatars/nope/missing.webp",
        { method: "GET" },
        testBindings(),
      );
      expect(res.status).toBe(404);
    });
  });

  describe("GET /me/meishi-assets/*（存在しないキー・不正パス）", () => {
    it("存在しないキーは 404", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/meishi-assets/meishi-assets/nope/missing.webp",
        { method: "GET" },
        testBindings(),
      );
      expect(res.status).toBe(404);
    });

    it("meishi-assets/ キーに一致しないパスは 404", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/meishi-assets/avatars/x/icon.webp",
        { method: "GET" },
        testBindings(),
      );
      expect(res.status).toBe(404);
    });
  });

  describe("不正なJWT（userId が null）", () => {
    it("401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue({
        userId: null,
      } as unknown as ReturnType<typeof getAuth>);

      const app = buildApp();
      const res = await app.request(
        "/me/profile",
        {
          method: "GET",
        },
        {
          DB: env.DB,
          CLERK_SECRET_KEY: "test_secret",
          CLERK_PUBLISHABLE_KEY: "test_pub",
        },
      );

      expect(res.status).toBe(401);
    });
  });
});

describe("DELETE /me（アカウント削除）", () => {
  const OTHER_ID = "user_other001";
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    clerkUsers.getUser.mockReset();
    clerkUsers.deleteUser.mockReset();
    clerkUsers.getUser.mockResolvedValue({
      username: null,
      firstName: null,
      lastName: null,
    });
    clerkUsers.deleteUser.mockResolvedValue({});
    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
    } as ReturnType<typeof getAuth>);
  });

  async function seedUserData() {
    const now = new Date();
    await db.insert(users).values([
      {
        id: USER_ID,
        username: "削除する本人",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: OTHER_ID,
        username: "他ユーザー",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db
      .insert(annictWorks)
      .values({ annictWorkId: 100, title: "作品A", updatedAt: now });
    await db.insert(watchHistory).values([
      {
        userId: USER_ID,
        annictWorkId: 100,
        state: "WATCHED",
        updatedAt: now,
      },
      {
        userId: OTHER_ID,
        annictWorkId: 100,
        state: "WATCHING",
        updatedAt: now,
      },
    ]);
    await db.insert(favorites).values([
      { userId: USER_ID, annictWorkId: 100, createdAt: now },
      { userId: OTHER_ID, annictWorkId: 100, createdAt: now },
    ]);
    await db.insert(friends).values([
      { userId: USER_ID, friendId: OTHER_ID, createdAt: now },
      { userId: OTHER_ID, friendId: USER_ID, createdAt: now },
    ]);
    await db.insert(friendNotes).values([
      {
        ownerId: USER_ID,
        friendId: OTHER_ID,
        body: "自分のメモ",
        updatedAt: now,
      },
      {
        ownerId: OTHER_ID,
        friendId: USER_ID,
        body: "相手のメモ",
        updatedAt: now,
      },
    ]);
    await db.insert(exchangeRecords).values([
      {
        ownerId: USER_ID,
        friendId: OTHER_ID,
        source: "qr",
        metAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        ownerId: OTHER_ID,
        friendId: USER_ID,
        source: "qr",
        metAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(friendThanks).values([
      {
        senderId: USER_ID,
        recipientId: OTHER_ID,
        presetKey: "thanks_for_card",
        body: "自分が送ったお礼",
        createdAt: now,
      },
      {
        senderId: OTHER_ID,
        recipientId: USER_ID,
        presetKey: "enjoyed_talking",
        body: "相手から届いたお礼",
        createdAt: now,
      },
    ]);
    await db.insert(userGenres).values([
      { userId: USER_ID, genre: "SF" },
      { userId: OTHER_ID, genre: "日常" },
    ]);
    await db.insert(reports).values([
      {
        reporterId: USER_ID,
        reportedUserId: OTHER_ID,
        reason: "スパム",
        createdAt: now,
      },
      {
        reporterId: OTHER_ID,
        reportedUserId: USER_ID,
        reason: "迷惑行為",
        createdAt: now,
      },
    ]);
    await db.insert(blocks).values([
      { blockerId: USER_ID, blockedId: OTHER_ID, createdAt: now },
      { blockerId: OTHER_ID, blockedId: USER_ID, createdAt: now },
    ]);
    await db.insert(feedbacks).values([
      { userId: USER_ID, category: "bug", body: "落ちる", createdAt: now },
      { userId: OTHER_ID, category: "request", body: "要望", createdAt: now },
    ]);
    await db.insert(tierLists).values([
      {
        userId: USER_ID,
        kind: "season",
        season: "2026-spring",
        title: "自分の tier 表",
        tiersJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: OTHER_ID,
        kind: "season",
        season: "2026-spring",
        title: "他人の tier 表",
        tiersJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    const lists = await db
      .select({ id: tierLists.id, userId: tierLists.userId })
      .from(tierLists);
    const myListId = lists.find((l) => l.userId === USER_ID)?.id;
    const otherListId = lists.find((l) => l.userId === OTHER_ID)?.id;
    if (myListId === undefined || otherListId === undefined) {
      throw new Error("seed failed");
    }
    await db.insert(tierListItems).values([
      { tierListId: myListId, annictWorkId: 100, tierKey: "S", position: 0 },
      { tierListId: otherListId, annictWorkId: 100, tierKey: "S", position: 0 },
    ]);
    await db.insert(annictTokens).values([
      {
        userId: USER_ID,
        encryptedToken: "enc-me",
        annictUserId: 1,
        scope: "read",
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: OTHER_ID,
        encryptedToken: "enc-other",
        annictUserId: 2,
        scope: "read",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await env.AVATARS.put(
      `avatars/${USER_ID}/icon.webp`,
      new Uint8Array([1, 2, 3]),
    );
    await env.AVATARS.put(
      `avatars/${OTHER_ID}/icon.webp`,
      new Uint8Array([4, 5, 6]),
    );
    await env.AVATARS.put(
      `meishi-assets/${USER_ID}/img.webp`,
      new Uint8Array([7, 8, 9]),
    );
    await env.AVATARS.put(
      `meishi-assets/${OTHER_ID}/img.webp`,
      new Uint8Array([10, 11, 12]),
    );
    return { myListId, otherListId };
  }

  it("認証なしは 401", async () => {
    vi.mocked(getAuth).mockReturnValue(
      null as unknown as ReturnType<typeof getAuth>,
    );

    const app = buildApp();
    const res = await app.request("/me", { method: "DELETE" }, testBindings());

    expect(res.status).toBe(401);
    expect(clerkUsers.deleteUser).not.toHaveBeenCalled();
  });

  it("自分の全データが削除され、他ユーザーのデータは残る", async () => {
    const { myListId, otherListId } = await seedUserData();

    const app = buildApp();
    const res = await app.request("/me", { method: "DELETE" }, testBindings());

    expect(res.status).toBe(204);
    expect(clerkUsers.deleteUser).toHaveBeenCalledWith(USER_ID);

    expect(
      await db.select().from(users).where(eq(users.id, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(annictTokens)
        .where(eq(annictTokens.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(watchHistory)
        .where(eq(watchHistory.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db.select().from(favorites).where(eq(favorites.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(friends)
        .where(or(eq(friends.userId, USER_ID), eq(friends.friendId, USER_ID))),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(friendNotes)
        .where(
          or(
            eq(friendNotes.ownerId, USER_ID),
            eq(friendNotes.friendId, USER_ID),
          ),
        ),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(exchangeRecords)
        .where(
          or(
            eq(exchangeRecords.ownerId, USER_ID),
            eq(exchangeRecords.friendId, USER_ID),
          ),
        ),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(friendThanks)
        .where(
          or(
            eq(friendThanks.senderId, USER_ID),
            eq(friendThanks.recipientId, USER_ID),
          ),
        ),
    ).toHaveLength(0);
    expect(
      await db.select().from(userGenres).where(eq(userGenres.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(reports)
        .where(
          or(
            eq(reports.reporterId, USER_ID),
            eq(reports.reportedUserId, USER_ID),
          ),
        ),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(blocks)
        .where(
          or(eq(blocks.blockerId, USER_ID), eq(blocks.blockedId, USER_ID)),
        ),
    ).toHaveLength(0);
    expect(
      await db.select().from(feedbacks).where(eq(feedbacks.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db.select().from(tierLists).where(eq(tierLists.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(tierListItems)
        .where(inArray(tierListItems.tierListId, [myListId])),
    ).toHaveLength(0);

    expect(
      await db
        .select()
        .from(deletedUsers)
        .where(eq(deletedUsers.userId, USER_ID)),
    ).toHaveLength(1);

    expect(
      await db.select().from(users).where(eq(users.id, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(annictTokens)
        .where(eq(annictTokens.userId, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(watchHistory)
        .where(eq(watchHistory.userId, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db.select().from(favorites).where(eq(favorites.userId, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db.select().from(userGenres).where(eq(userGenres.userId, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db.select().from(feedbacks).where(eq(feedbacks.userId, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db.select().from(tierLists).where(eq(tierLists.userId, OTHER_ID)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(tierListItems)
        .where(eq(tierListItems.tierListId, otherListId)),
    ).toHaveLength(1);

    expect(await env.AVATARS.get(`avatars/${USER_ID}/icon.webp`)).toBeNull();
    expect(
      await env.AVATARS.get(`avatars/${OTHER_ID}/icon.webp`),
    ).not.toBeNull();
    expect(
      await env.AVATARS.get(`meishi-assets/${USER_ID}/img.webp`),
    ).toBeNull();
    expect(
      await env.AVATARS.get(`meishi-assets/${OTHER_ID}/img.webp`),
    ).not.toBeNull();

    expect(await db.select().from(annictWorks)).toHaveLength(1);
  });

  it("Clerk 削除に失敗したら 500 を返す", async () => {
    await seedUserData();
    clerkUsers.deleteUser.mockRejectedValue(new Error("clerk unavailable"));

    const app = buildApp();
    const res = await app.request("/me", { method: "DELETE" }, testBindings());

    expect(res.status).toBe(500);
  });

  it("削除直後に残存 JWT でアクセスしても users 行が再作成されない（issue #144）", async () => {
    await seedUserData();

    const app = buildApp();
    const res = await app.request("/me", { method: "DELETE" }, testBindings());
    expect(res.status).toBe(204);

    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
      sessionClaims: { iat: Math.floor(Date.now() / 1000) - 120 },
    } as ReturnType<typeof getAuth>);

    for (const [method, path, init] of [
      ["GET", "/me/profile", {}],
      [
        "PUT",
        "/me/profile",
        {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "復活させようとする更新" }),
        },
      ],
      [
        "PUT",
        "/me/profile/avatar",
        {
          headers: { "Content-Type": "image/webp" },
          body: new Uint8Array([1, 2, 3]),
        },
      ],
    ] as const) {
      const stale = await app.request(
        path,
        { method, ...init },
        testBindings(),
      );
      expect(stale.status).toBe(401);
    }

    expect(
      await db.select().from(users).where(eq(users.id, USER_ID)),
    ).toHaveLength(0);
  });

  it("Clerk 削除失敗後、新しい iat のトークンで再試行できる（tombstone の自己修復）", async () => {
    await seedUserData();
    clerkUsers.deleteUser.mockRejectedValueOnce(new Error("clerk unavailable"));

    const app = buildApp();
    const failed = await app.request(
      "/me",
      { method: "DELETE" },
      testBindings(),
    );
    expect(failed.status).toBe(500);
    expect(
      await db
        .select()
        .from(deletedUsers)
        .where(eq(deletedUsers.userId, USER_ID)),
    ).toHaveLength(1);

    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
      sessionClaims: { iat: Math.floor(Date.now() / 1000) + 60 },
    } as ReturnType<typeof getAuth>);
    clerkUsers.deleteUser.mockResolvedValue({});

    const retried = await app.request(
      "/me",
      { method: "DELETE" },
      testBindings(),
    );
    expect(retried.status).toBe(204);
    expect(clerkUsers.deleteUser).toHaveBeenCalledTimes(2);
  });

  it("Clerk 削除失敗後、同じ残存 JWT のまま削除を再試行できる（冪等）", async () => {
    await seedUserData();
    clerkUsers.deleteUser.mockRejectedValueOnce(new Error("clerk unavailable"));

    const app = buildApp();
    const failed = await app.request(
      "/me",
      { method: "DELETE" },
      testBindings(),
    );
    expect(failed.status).toBe(500);

    clerkUsers.deleteUser.mockResolvedValue({});
    const retried = await app.request(
      "/me",
      { method: "DELETE" },
      testBindings(),
    );
    expect(retried.status).toBe(204);
    expect(clerkUsers.deleteUser).toHaveBeenCalledTimes(2);
  });

  it("Clerk 側で既に削除済み（deleteUser が 404）でも 204 を返す", async () => {
    await seedUserData();
    clerkUsers.deleteUser.mockRejectedValue(
      new ClerkAPIResponseError("not found", {
        data: [],
        status: 404,
        clerkTraceId: "trace_test",
      }),
    );

    const app = buildApp();
    const res = await app.request("/me", { method: "DELETE" }, testBindings());
    expect(res.status).toBe(204);
  });
});

describe("GET /me/deletion-summary（削除対象データの件数）", () => {
  const OTHER_ID = "user_other001";
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    clerkUsers.getUser.mockReset();
    clerkUsers.getUser.mockResolvedValue({
      username: null,
      firstName: null,
      lastName: null,
    });
    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
    } as ReturnType<typeof getAuth>);
  });

  it("認証なしは 401", async () => {
    vi.mocked(getAuth).mockReturnValue(
      null as unknown as ReturnType<typeof getAuth>,
    );

    const app = buildApp();
    const res = await app.request(
      "/me/deletion-summary",
      { method: "GET" },
      testBindings(),
    );

    expect(res.status).toBe(401);
  });

  it("データが無いユーザーは全項目 0", async () => {
    const app = buildApp();
    const res = await app.request(
      "/me/deletion-summary",
      { method: "GET" },
      testBindings(),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      watchHistories: 0,
      favorites: 0,
      friends: 0,
      tierLists: 0,
      workLists: 0,
    });
  });

  it("自分のデータだけが数えられ、tierLists は 3 種の合計になる", async () => {
    const now = new Date();
    await db.insert(users).values([
      {
        id: USER_ID,
        username: "本人",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: OTHER_ID,
        username: "他人",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db
      .insert(annictWorks)
      .values({ annictWorkId: 100, title: "作品A", updatedAt: now });
    await db.insert(watchHistory).values([
      {
        userId: USER_ID,
        annictWorkId: 100,
        state: "WATCHED",
        updatedAt: now,
      },
      {
        userId: OTHER_ID,
        annictWorkId: 100,
        state: "WATCHING",
        updatedAt: now,
      },
    ]);
    await db.insert(favorites).values([
      { userId: USER_ID, annictWorkId: 100, createdAt: now },
      { userId: OTHER_ID, annictWorkId: 100, createdAt: now },
    ]);
    await db
      .insert(friends)
      .values([{ userId: USER_ID, friendId: OTHER_ID, createdAt: now }]);
    await db.insert(tierLists).values([
      {
        userId: USER_ID,
        kind: "season",
        season: "2026-spring",
        title: "シーズン tier",
        tiersJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: OTHER_ID,
        kind: "season",
        season: "2026-spring",
        title: "他人の tier",
        tiersJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(tierLists).values([
      {
        userId: USER_ID,
        kind: "character",
        annictWorkId: 100,
        title: "キャラ tier",
        tiersJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: USER_ID,
        kind: "custom",
        title: "自由 tier",
        tiersJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(workLists).values([
      {
        userId: USER_ID,
        title: "自分のリスト",
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: OTHER_ID,
        title: "他人のリスト",
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const app = buildApp();
    const res = await app.request(
      "/me/deletion-summary",
      { method: "GET" },
      testBindings(),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      watchHistories: 1,
      favorites: 1,
      friends: 1,
      tierLists: 3,
      workLists: 1,
    });
  });
});

describe("POST /me/deletion-feedback（退会理由の記録）", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    clerkUsers.getUser.mockReset();
    clerkUsers.getUser.mockResolvedValue({
      username: null,
      firstName: null,
      lastName: null,
    });
    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
    } as ReturnType<typeof getAuth>);
  });

  function postFeedback(body: unknown) {
    const app = buildApp();
    return app.request(
      "/me/deletion-feedback",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      testBindings(),
    );
  }

  it("認証なしは 401", async () => {
    vi.mocked(getAuth).mockReturnValue(
      null as unknown as ReturnType<typeof getAuth>,
    );

    const res = await postFeedback({ reasons: ["other"] });

    expect(res.status).toBe(401);
  });

  it("選択理由＋自由記述を user_id と紐付けずに保存する", async () => {
    const res = await postFeedback({
      reasons: ["hard_to_use", "other"],
      freeText: "使い方が分かりませんでした",
    });

    expect(res.status).toBe(201);
    const rows = await db.select().from(deletionFeedbacks);
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row).toMatchObject({
      reasons: '["hard_to_use","other"]',
      freeText: "使い方が分かりませんでした",
    });
    expect("userId" in row).toBe(false);
    expect("user_id" in row).toBe(false);
  });

  it("選択理由のみ・自由記述のみでも記録できる", async () => {
    expect((await postFeedback({ reasons: ["not_using"] })).status).toBe(201);
    expect((await postFeedback({ freeText: "特になし" })).status).toBe(201);
    expect(await db.select().from(deletionFeedbacks)).toHaveLength(2);
  });

  it("理由も自由記述も無い body は 400", async () => {
    expect((await postFeedback({})).status).toBe(400);
    expect((await postFeedback({ reasons: [] })).status).toBe(400);
  });
});

describe("ハンドル", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    clerkUsers.getUser.mockReset();
    clerkUsers.getUser.mockResolvedValue({
      username: null,
      firstName: null,
      lastName: null,
    });
    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
    } as ReturnType<typeof getAuth>);
  });

  function putProfile(body: unknown) {
    const app = buildApp();
    return app.request(
      "/me/profile",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      testBindings(),
    );
  }

  it("PUT /me/profile: ハンドルを設定できる", async () => {
    const res = await putProfile({ handle: "uomi_123" });
    expect(res.status).toBe(200);
    const body = await res.json<{ handle: string | null }>();
    expect(body.handle).toBe("uomi_123");
  });

  it("PUT /me/profile: ハンドルだけの更新は既存のプロフィールを残す", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: USER_ID,
      username: "既存の表示名",
      bio: "既存の自己紹介",
      favoriteQuote: "既存のセリフ",
      createdAt: now,
      updatedAt: now,
    });

    const res = await putProfile({ handle: "uomi_123" });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      username: "既存の表示名",
      handle: "uomi_123",
      bio: "既存の自己紹介",
      favoriteQuote: "既存のセリフ",
    });
  });

  it("PUT /me/profile: 不正なハンドルは理由別の code を返す", async () => {
    const res = await putProfile({ handle: "user" });
    expect(res.status).toBe(400);
    await expect(res.json<{ code: string }>()).resolves.toMatchObject({
      code: "handle_reserved",
    });
  });

  it("PUT /me/profile: 大文字小文字を区別せず重複したハンドルは 409 を返す", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_other_handle",
      username: "別ユーザー",
      handle: "taken_handle",
      createdAt: now,
      updatedAt: now,
    });

    const res = await putProfile({ handle: "taken_handle" });
    expect(res.status).toBe(409);
    await expect(res.json<{ code: string }>()).resolves.toMatchObject({
      code: "handle_taken",
    });
  });

  it("GET /me/handle-availability: 形式・予約語・重複を返し、自分のハンドルは使える", async () => {
    const now = new Date();
    await db.insert(users).values([
      {
        id: USER_ID,
        username: "自分",
        handle: "my_handle",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "user_other_availability",
        username: "別ユーザー",
        handle: "taken_handle",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    const app = buildApp();
    const get = (handle: string) =>
      app.request(
        `/me/handle-availability?handle=${encodeURIComponent(handle)}`,
        {},
        testBindings(),
      );

    await expect((await get("my_handle")).json()).resolves.toMatchObject({
      available: true,
      reason: null,
    });
    await expect((await get("taken_handle")).json()).resolves.toMatchObject({
      available: false,
      reason: "handle_taken",
    });
    await expect((await get("user")).json()).resolves.toMatchObject({
      available: false,
      reason: "handle_reserved",
    });
    await expect((await get("ab")).json()).resolves.toMatchObject({
      available: false,
      reason: "handle_too_short",
    });
  });
});
