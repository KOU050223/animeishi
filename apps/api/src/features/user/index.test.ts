import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { user } from "@api/features/user";
import {
  annictWorks,
  episodeRecords,
  favorites,
  users,
  userGenres,
  watchHistory,
} from "@api/db/schema";

// optionalAuth 経由で呼ばれる @clerk/hono の挙動を再現する。
// "handshake": Accept: text/html のドキュメント取得などで Clerk が
//              next を呼ばず handshake 応答を返すケース（clerkAuth 未設定）。
// "next"     : middleware は通るが getAuth が throw するケース。
const clerkMock = vi.hoisted(() => ({
  calls: 0,
  behavior: "handshake" as "next" | "handshake",
}));

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => {
    clerkMock.calls++;
    return async (_c: unknown, next: () => Promise<void>) => {
      if (clerkMock.behavior === "handshake") {
        return new Response(null, { status: 307 });
      }
      await next();
    };
  },
  getAuth: () => {
    throw new Error(
      "Clerk: getAuth() called without clerkMiddleware() being applied.",
    );
  },
}));

type TestEnv = {
  Bindings: {
    DB: D1Database;
    AVATARS: R2Bucket;
    PUBLIC_WEB_URL?: string;
    CLERK_SECRET_KEY?: string;
    CLERK_PUBLISHABLE_KEY?: string;
  };
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/user", user);
  return app;
}

const TEST_BINDINGS = { DB: env.DB, AVATARS: env.AVATARS };

async function insertPublicUser(
  db: Awaited<ReturnType<typeof setupTestDb>>,
  uid: string,
  visibility: Partial<typeof users.$inferInsert> = {},
) {
  const now = new Date();
  await db.insert(users).values({
    ...visibility,
    id: uid,
    username: "公開ユーザー",
    createdAt: now,
    updatedAt: now,
  });
}

async function insertWatchData(
  db: Awaited<ReturnType<typeof setupTestDb>>,
  uid: string,
) {
  const now = new Date();
  await db.insert(annictWorks).values([
    { annictWorkId: 1001, title: "作品A", updatedAt: now },
    { annictWorkId: 1002, title: "作品B", updatedAt: now },
    { annictWorkId: 1003, title: "作品C", updatedAt: now },
  ]);
  await db.insert(watchHistory).values([
    {
      userId: uid,
      annictWorkId: 1001,
      state: "WATCHED",
      updatedAt: new Date("2026-10-10T00:00:00Z"),
    },
    {
      userId: uid,
      annictWorkId: 1002,
      state: "WATCHED",
      updatedAt: new Date("2026-10-11T00:00:00Z"),
    },
    {
      userId: uid,
      annictWorkId: 1003,
      state: "WATCHING",
      updatedAt: new Date("2026-10-12T00:00:00Z"),
    },
  ]);
  await db.insert(favorites).values({
    userId: uid,
    annictWorkId: 1001,
    createdAt: new Date("2026-10-13T00:00:00Z"),
  });
}

describe("GET /user/:uid", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
  });

  it("存在しない uid は 404 を返す", async () => {
    const app = buildApp();
    const res = await app.request(
      "/user/user_notexist",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(404);
  });

  it("非公開ユーザー (isPublic=false) は 404 を返す", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_private001",
      username: "秘密のユーザー",
      basicVisibility: "friends",
      createdAt: now,
      updatedAt: now,
    });

    const app = buildApp();
    const res = await app.request(
      "/user/user_private001",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(404);
  });

  it("公開ユーザーを JSON で取得できる", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_public001",
      username: "公開ユーザー",
      bio: "自己紹介です",
      favoriteQuote: "好きな言葉",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(userGenres).values([
      { userId: "user_public001", genre: "アクション" },
      { userId: "user_public001", genre: "SF" },
    ]);

    const app = buildApp();
    const res = await app.request(
      "/user/user_public001",
      { method: "GET", headers: { Accept: "application/json" } },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = await res.json<{
      id: string;
      username: string;
      bio: string;
      favoriteQuote: string;
      genres: string[];
    }>();
    expect(body.id).toBe("user_public001");
    expect(body.username).toBe("公開ユーザー");
    expect(body.bio).toBe("自己紹介です");
    expect(body.favoriteQuote).toBe("好きな言葉");
    expect(body.genres.toSorted()).toEqual(["SF", "アクション"]);
  });

  it("Accept: text/html のとき OGP 付き HTML を返す", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_ogp001",
      username: "OGPユーザー",
      bio: "HTML確認用",
      createdAt: now,
      updatedAt: now,
    });

    const app = buildApp();
    const res = await app.request(
      "/user/user_ogp001",
      { method: "GET", headers: { Accept: "text/html" } },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(200);
    const ct = res.headers.get("content-type") ?? "";
    expect(ct).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("og:title");
    expect(html).toContain("og:description");
    expect(html).toContain("OGPユーザー");
    expect(html).toContain(
      'property="og:url" content="http://localhost/user/user_ogp001"',
    );
    expect(html).toContain(
      'rel="canonical" href="http://localhost/user/user_ogp001"',
    );
    expect(html).toContain('property="og:site_name" content="アニ名刺"');
  });

  it("PUBLIC_WEB_URL 設定時は og:url / canonical が Web ドメインを指す", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_ogp002",
      username: "Web正規ユーザー",
      createdAt: now,
      updatedAt: now,
    });

    const app = buildApp();
    const res = await app.request(
      "/user/user_ogp002",
      { method: "GET", headers: { Accept: "text/html" } },
      { ...TEST_BINDINGS, PUBLIC_WEB_URL: "https://animeishi.uomi.dev" },
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(
      'property="og:url" content="https://animeishi.uomi.dev/user/user_ogp002"',
    );
    expect(html).toContain(
      'rel="canonical" href="https://animeishi.uomi.dev/user/user_ogp002"',
    );
  });

  it("存在しない uid を text/html で取得すると 404 HTML を返す", async () => {
    const app = buildApp();
    const res = await app.request(
      "/user/user_notexist",
      { method: "GET", headers: { Accept: "text/html" } },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(404);
    const ct = res.headers.get("content-type") ?? "";
    expect(ct).toContain("text/html");
  });

  describe("視聴サマリ", () => {
    it("OGP HTML に視聴サマリとスナップショット注記を含める", async () => {
      await insertPublicUser(db, "user_summary001", {
        watchHistoryVisibility: "public",
      });
      await insertWatchData(db, "user_summary001");

      const app = buildApp();
      const res = await app.request(
        "/user/user_summary001",
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain(
        "視聴済み2作品・視聴中1作品・推し1作品（2026/10/13時点）",
      );
      expect(html).toContain('class="stats"');
      expect(html).toContain("推し: 作品A");
      expect(html).toContain("スナップショット");
      expect(html).toContain("2026/10/13");
    });

    it("JSON レスポンスに watchSummary を含める", async () => {
      await insertPublicUser(db, "user_summary002", {
        watchHistoryVisibility: "public",
      });
      await insertWatchData(db, "user_summary002");

      const app = buildApp();
      const res = await app.request(
        "/user/user_summary002",
        { method: "GET", headers: { Accept: "application/json" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<{
        watchSummary: {
          watchedCount: number;
          watchingCount: number;
          wannaWatchCount: number;
          syncedAt: string | null;
        };
        favorites: { count: number; titles: string[] };
      }>();
      expect(body.watchSummary).toEqual({
        watchedCount: 2,
        watchingCount: 1,
        wannaWatchCount: 0,
        syncedAt: "2026-10-13T00:00:00.000Z",
      });
      expect(body.favorites).toEqual({ count: 1, titles: ["作品A"] });
    });

    it("キャッシュが無いユーザーはサマリを出さず従来どおりの OGP を返す", async () => {
      await insertPublicUser(db, "user_summary003");

      const app = buildApp();
      const res = await app.request(
        "/user/user_summary003",
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).not.toContain('class="stats"');
      expect(html).not.toContain("スナップショット");
      expect(html).toContain("公開ユーザー のアニメプロフィール");
    });

    it("集計対象外の状態（ON_HOLD 等）だけのキャッシュでは注記も出さない", async () => {
      await insertPublicUser(db, "user_summary004");
      await db.insert(annictWorks).values({
        annictWorkId: 2001,
        title: "中断作品",
        updatedAt: new Date(),
      });
      await db.insert(watchHistory).values({
        userId: "user_summary004",
        annictWorkId: 2001,
        state: "ON_HOLD",
        updatedAt: new Date("2026-10-12T00:00:00Z"),
      });

      const app = buildApp();
      const res = await app.request(
        "/user/user_summary004",
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).not.toContain('class="stats"');
      expect(html).not.toContain("スナップショット");
    });
  });

  describe("nowWatching", () => {
    async function insertEpisodeRecord(
      uid: string,
      record: {
        annictWorkId: number;
        annictEpisodeId: number;
        recordedAt: Date;
      },
    ) {
      await db.insert(episodeRecords).values({
        userId: uid,
        annictWorkId: record.annictWorkId,
        annictEpisodeId: record.annictEpisodeId,
        source: "animeishi",
        recordedAt: record.recordedAt,
        createdAt: new Date(),
      });
    }

    it("直近 24 時間以内の記録があれば最新 1 件を返す", async () => {
      await insertPublicUser(db, "user_nw001", {
        watchHistoryVisibility: "public",
      });
      const now = new Date();
      await db.insert(annictWorks).values([
        {
          annictWorkId: 3001,
          title: "旧作",
          seasonName: "2025-autumn",
          seasonYear: 2025,
          updatedAt: now,
        },
        {
          annictWorkId: 3002,
          title: "新作",
          titleEn: "New Anime",
          seasonName: "2026-autumn",
          seasonYear: 2026,
          updatedAt: now,
        },
      ]);
      await insertEpisodeRecord("user_nw001", {
        annictWorkId: 3001,
        annictEpisodeId: 501,
        recordedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      });
      const latestRecordedAt = new Date(
        Math.floor(Date.now() / 1000) * 1000 - 60 * 1000,
      );
      await insertEpisodeRecord("user_nw001", {
        annictWorkId: 3002,
        annictEpisodeId: 502,
        recordedAt: latestRecordedAt,
      });
      await insertPublicUser(db, "user_other001");
      await insertEpisodeRecord("user_other001", {
        annictWorkId: 3001,
        annictEpisodeId: 503,
        recordedAt: new Date(),
      });

      const app = buildApp();
      const res = await app.request(
        "/user/user_nw001",
        { method: "GET", headers: { Accept: "application/json" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<{
        nowWatching: {
          annictWorkId: number;
          annictEpisodeId: number;
          title: string;
          titleEn: string | null;
          seasonName: string | null;
          seasonYear: number | null;
          hostedImageUrl: string | null;
          recordedAt: string;
        } | null;
      }>();
      expect(body.nowWatching).not.toBeNull();
      expect(body.nowWatching?.annictWorkId).toBe(3002);
      expect(body.nowWatching?.annictEpisodeId).toBe(502);
      expect(body.nowWatching?.title).toBe("新作");
      expect(body.nowWatching?.titleEn).toBe("New Anime");
      expect(body.nowWatching?.seasonName).toBe("2026-autumn");
      expect(body.nowWatching?.seasonYear).toBe(2026);
      expect(body.nowWatching?.hostedImageUrl).toBe(
        "http://localhost/images/works/3002",
      );
      expect(body.nowWatching?.recordedAt).toBe(latestRecordedAt.toISOString());
    });

    it("24 時間より古い記録しか無ければ nowWatching は null", async () => {
      await insertPublicUser(db, "user_nw002", {
        watchHistoryVisibility: "public",
      });
      await db.insert(annictWorks).values({
        annictWorkId: 3001,
        title: "旧作",
        updatedAt: new Date(),
      });
      await insertEpisodeRecord("user_nw002", {
        annictWorkId: 3001,
        annictEpisodeId: 501,
        recordedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });

      const app = buildApp();
      const res = await app.request(
        "/user/user_nw002",
        { method: "GET", headers: { Accept: "application/json" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<{ nowWatching: unknown }>();
      expect(body.nowWatching).toBeNull();
    });

    it("記録が無ければ nowWatching は null", async () => {
      await insertPublicUser(db, "user_nw003", {
        watchHistoryVisibility: "public",
      });

      const app = buildApp();
      const res = await app.request(
        "/user/user_nw003",
        { method: "GET", headers: { Accept: "application/json" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<{ nowWatching: unknown }>();
      expect(body.nowWatching).toBeNull();
    });
  });

  describe("キャッシュ・出し分けヘッダ", () => {
    it("JSON レスポンスに Vary: Accept を付与する", async () => {
      await insertPublicUser(db, "user_vary001");

      const app = buildApp();
      const res = await app.request(
        "/user/user_vary001",
        { method: "GET", headers: { Accept: "application/json" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("vary")).toContain("Accept");
    });

    it("HTML レスポンスに Vary: Accept を付与する", async () => {
      await insertPublicUser(db, "user_vary002");

      const app = buildApp();
      const res = await app.request(
        "/user/user_vary002",
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("vary")).toContain("Accept");
    });

    it("HTML レスポンスの Cache-Control は private（閲覧者依存のブロック判定があるため共有キャッシュ不可）", async () => {
      await insertPublicUser(db, "user_cache001");

      const app = buildApp();
      const res = await app.request(
        "/user/user_cache001",
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const cacheControl = res.headers.get("cache-control") ?? "";
      expect(cacheControl).toContain("private");
      expect(cacheControl).not.toContain("public");
    });
  });

  describe("公開プロフィール HTML の導線", () => {
    it("PUBLIC_WEB_URL 設定時は Web 版プロフィールへのリンクを併記する", async () => {
      await insertPublicUser(db, "user_weblink001");

      const app = buildApp();
      const res = await app.request(
        "/user/user_weblink001",
        { method: "GET", headers: { Accept: "text/html" } },
        { ...TEST_BINDINGS, PUBLIC_WEB_URL: "https://animeishi.uomi.dev" },
      );
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain(
        'href="https://animeishi.uomi.dev/user/user_weblink001"',
      );
      expect(html).toContain('href="animeishi://user/user_weblink001"');
    });
  });

  describe("og:image", () => {
    const snapshotKey = (uid: string) =>
      `meishi-assets/${uid}/public-snapshot.png`;

    it("スナップショットがあるとき og:image / twitter:image に名刺画像を使い large image カードにする", async () => {
      const uid = "user_ogpimg001";
      const now = new Date();
      await db.insert(users).values({
        id: uid,
        username: "名刺持ちユーザー",
        profileImageUrl: "https://img.example/avatar.png",
        createdAt: now,
        updatedAt: now,
      });
      await env.AVATARS.put(snapshotKey(uid), new Uint8Array([1]), {
        httpMetadata: { contentType: "image/png" },
      });

      const app = buildApp();
      const res = await app.request(
        `/user/${uid}`,
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const html = await res.text();
      const snapshotPath = `/me/meishi-assets/${snapshotKey(uid)}`;
      expect(html).toContain(
        `property="og:image" content="http://localhost${snapshotPath}`,
      );
      expect(html).toContain(
        `name="twitter:image" content="http://localhost${snapshotPath}`,
      );
      expect(html).toContain(
        'name="twitter:card" content="summary_large_image"',
      );
      expect(html).toContain(
        'class="avatar" src="https://img.example/avatar.png"',
      );
    });

    it("スナップショットが無いとき og:image は従来どおりアバターで summary カードのまま", async () => {
      const uid = "user_ogpimg002";
      const now = new Date();
      await db.insert(users).values({
        id: uid,
        username: "アバターのみ",
        profileImageUrl: "https://img.example/avatar.png",
        createdAt: now,
        updatedAt: now,
      });

      const app = buildApp();
      const res = await app.request(
        `/user/${uid}`,
        { method: "GET", headers: { Accept: "text/html" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain(
        'property="og:image" content="https://img.example/avatar.png"',
      );
      expect(html).toContain('name="twitter:card" content="summary"');
      expect(html).not.toContain("summary_large_image");
    });

    it("スナップショットがあるとき JSON の meishiSnapshotUrl に同じ画像 URL が載る", async () => {
      const uid = "user_ogpimg003";
      await insertPublicUser(db, uid);
      await env.AVATARS.put(snapshotKey(uid), new Uint8Array([1]), {
        httpMetadata: { contentType: "image/png" },
      });

      const app = buildApp();
      const res = await app.request(
        `/user/${uid}`,
        { method: "GET", headers: { Accept: "application/json" } },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(200);
      const body = await res.json<{ meishiSnapshotUrl: string | null }>();
      expect(body.meishiSnapshotUrl).toContain(
        `/me/meishi-assets/${snapshotKey(uid)}`,
      );
    });
  });

  describe("optionalAuth 回帰（Accept: text/html）", () => {
    const CLERK_BINDINGS = {
      ...TEST_BINDINGS,
      CLERK_SECRET_KEY: "test_secret",
      CLERK_PUBLISHABLE_KEY: "test_pub",
    };

    beforeEach(() => {
      clerkMock.calls = 0;
      clerkMock.behavior = "handshake";
    });

    it("Authorization ヘッダ無しでは Clerk を呼ばず 200 HTML を返す", async () => {
      await insertPublicUser(db, "user_regress001");

      const app = buildApp();
      const res = await app.request(
        "/user/user_regress001",
        { method: "GET", headers: { Accept: "text/html" } },
        CLERK_BINDINGS,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("text/html");
      expect(clerkMock.calls).toBe(0);
    });

    it("無効な Bearer トークンで handshake 応答が返っても匿名で 200 HTML を返す", async () => {
      await insertPublicUser(db, "user_regress002");

      const app = buildApp();
      const res = await app.request(
        "/user/user_regress002",
        {
          method: "GET",
          headers: {
            Accept: "text/html",
            Authorization: "Bearer invalid-token",
          },
        },
        CLERK_BINDINGS,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("text/html");
    });

    it("Bearer 付きで getAuth が例外でも匿名で 200 HTML を返す", async () => {
      clerkMock.behavior = "next";
      await insertPublicUser(db, "user_regress003");

      const app = buildApp();
      const res = await app.request(
        "/user/user_regress003",
        {
          method: "GET",
          headers: {
            Accept: "text/html",
            Authorization: "Bearer invalid-token",
          },
        },
        CLERK_BINDINGS,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("text/html");
    });
  });
});

describe("GET /user/by-handle/:handle", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    clerkMock.behavior = "handshake";
  });

  it("ハンドルから公開プロフィール JSON を返す", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_handle_json",
      username: "ハンドルユーザー",
      handle: "public_handle",
      createdAt: now,
      updatedAt: now,
    });

    const app = buildApp();
    const res = await app.request(
      "/user/by-handle/public_handle",
      { method: "GET" },
      TEST_BINDINGS,
    );

    expect(res.status).toBe(200);
    await expect(
      res.json<{ id: string; handle: string | null }>(),
    ).resolves.toMatchObject({
      id: "user_handle_json",
      handle: "public_handle",
    });
  });

  it("OGP HTML の og:url と canonical はハンドル URL になる", async () => {
    const now = new Date();
    await db.insert(users).values({
      id: "user_handle_ogp",
      username: "ハンドルユーザー",
      handle: "ogp_handle",
      createdAt: now,
      updatedAt: now,
    });

    const app = buildApp();
    const res = await app.request(
      "/user/user_handle_ogp",
      { method: "GET", headers: { Accept: "text/html" } },
      { ...TEST_BINDINGS, PUBLIC_WEB_URL: "https://animeishi.uomi.dev" },
    );

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(
      'property="og:url" content="https://animeishi.uomi.dev/ogp_handle"',
    );
    expect(html).toContain(
      'rel="canonical" href="https://animeishi.uomi.dev/ogp_handle"',
    );
    expect(html).toContain('href="animeishi://user/user_handle_ogp"');
  });

  it("存在しないハンドルは 404 を返す", async () => {
    const app = buildApp();
    const res = await app.request(
      "/user/by-handle/not_exists",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(404);
  });
});
