import { describe, it, expect, beforeEach } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { user } from "@api/features/user";
import {
  favorites,
  friends,
  seasonCompletions,
  users,
  watchHistory,
  annictWorks,
} from "@api/db/schema";
import { currentAnnictSeason } from "@api/lib/annict/client";
import { verifyMeishiViewToken } from "../friends/qrExchangeToken";

const OWNER = "user_vis_owner";
const FRIEND = "user_vis_friend";
const STRANGER = "user_vis_stranger";
const QR_TOKEN_SECRET = "test_qr_secret";

type Db = Awaited<ReturnType<typeof setupTestDb>>;
type Body = {
  username: string;
  meishiSnapshotUrl: string | null;
  sections: Record<
    "meishi" | "achievements" | "watchHistory" | "oshi",
    "visible" | "friends_only" | "hidden"
  >;
  watchSummary: { watchedCount: number } | null;
  favorites: { count: number; titles: string[] } | null;
  achievements: { id: string; work?: { title: string } }[] | null;
};

function buildApp(viewerId?: string) {
  const app = applyApiErrorHandling(
    new Hono<{ Variables: { clerkUserId?: string } }>(),
  );
  app.use("*", async (c, next) => {
    if (viewerId) c.set("clerkUserId", viewerId);
    await next();
  });
  app.route("/user", user);
  return app;
}

async function view(viewerId?: string) {
  const res = await buildApp(viewerId).request(
    `/user/${OWNER}`,
    { method: "GET", headers: { Accept: "application/json" } },
    { DB: env.DB, AVATARS: env.AVATARS, QR_TOKEN_SECRET },
  );
  return res;
}

async function seed(db: Db, owner: Partial<typeof users.$inferInsert> = {}) {
  const now = new Date();
  await db.insert(users).values([
    { id: OWNER, username: "持ち主", createdAt: now, updatedAt: now, ...owner },
    { id: FRIEND, username: "フレンド", createdAt: now, updatedAt: now },
    { id: STRANGER, username: "他人", createdAt: now, updatedAt: now },
  ]);
  await db.insert(friends).values([
    { userId: OWNER, friendId: FRIEND, createdAt: now },
    { userId: FRIEND, friendId: OWNER, createdAt: now },
  ]);
  await db.insert(annictWorks).values({
    annictWorkId: 9001,
    title: "推しの作品",
    updatedAt: now,
  });
  await db.insert(watchHistory).values({
    userId: OWNER,
    annictWorkId: 9001,
    state: "WATCHED",
    updatedAt: now,
  });
  await db.insert(favorites).values({
    userId: OWNER,
    annictWorkId: 9001,
    createdAt: now,
  });
}

describe("GET /user/:uid の公開範囲", () => {
  let db: Db;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
  });

  it("既定では、視聴履歴は交換した相手にだけ見え、未交換の人には見出しだけ出す", async () => {
    await seed(db);

    const stranger = await (await view(STRANGER)).json<Body>();
    expect(stranger.sections.watchHistory).toBe("friends_only");
    expect(stranger.watchSummary).toBeNull();
    expect(stranger.favorites).toEqual({ count: 1, titles: ["推しの作品"] });

    const friend = await (await view(FRIEND)).json<Body>();
    expect(friend.sections.watchHistory).toBe("visible");
    expect(friend.watchSummary?.watchedCount).toBe(1);
  });

  it("非公開のセクションは、交換した相手にも見出しごと出さない", async () => {
    await seed(db, { oshiVisibility: "private" });

    const friend = await (await view(FRIEND)).json<Body>();
    expect(friend.sections.oshi).toBe("hidden");
    expect(friend.favorites).toBeNull();
  });

  it("本人には非公開のセクションも見える", async () => {
    await seed(db, { oshiVisibility: "private" });

    const self = await (await view(OWNER)).json<Body>();
    expect(self.sections.oshi).toBe("visible");
    expect(self.favorites?.count).toBe(1);
  });

  it("基本情報を交換した相手だけにした人は、未交換の人とサインインしていない人には 404", async () => {
    await seed(db, { basicVisibility: "friends" });

    expect((await view(STRANGER)).status).toBe(404);
    expect((await view()).status).toBe(404);
    expect((await view(FRIEND)).status).toBe(200);
  });

  it("交換した相手だけの名刺は、交換した相手にだけ署名付き URL で返す", async () => {
    await seed(db, { meishiVisibility: "friends" });
    await env.AVATARS.put(
      `meishi-assets/${OWNER}/public-snapshot.png`,
      new Uint8Array([1]),
      { customMetadata: { version: "v1" } },
    );

    const stranger = await (await view(STRANGER)).json<Body>();
    expect(stranger.meishiSnapshotUrl).toBeNull();

    const friend = await (await view(FRIEND)).json<Body>();
    expect(
      new URL(friend.meishiSnapshotUrl ?? "").searchParams.get("t"),
    ).toMatch(/^\d+\./);
  });

  it("非公開の名刺も、本人には本人用の署名付き URL で返す", async () => {
    await seed(db, { meishiVisibility: "private" });
    await env.AVATARS.put(
      `meishi-assets/${OWNER}/public-snapshot.png`,
      new Uint8Array([1]),
      { customMetadata: { version: "v1" } },
    );

    const friend = await (await view(FRIEND)).json<Body>();
    expect(friend.meishiSnapshotUrl).toBeNull();

    const self = await (await view(OWNER)).json<Body>();
    const t = new URL(self.meishiSnapshotUrl ?? "").searchParams.get("t");
    expect(
      await verifyMeishiViewToken(QR_TOKEN_SECRET, OWNER, t ?? "", "owner"),
    ).toBe(true);
  });

  it("称号は獲得済みのものだけ返し、今期完走は本人の判定結果を使う", async () => {
    await seed(db);
    await db.insert(seasonCompletions).values({
      userId: OWNER,
      seasonName: currentAnnictSeason(),
      annictWorkId: 9001,
      title: "推しの作品",
      earnedAt: new Date(),
    });

    const body = await (await view(STRANGER)).json<Body>();
    expect(body.achievements).toEqual([
      {
        id: "season_completion",
        kind: "season_completion",
        threshold: null,
        work: { annictWorkId: 9001, title: "推しの作品" },
      },
    ]);
  });

  it("称号を非公開にした人の称号は返さない", async () => {
    await seed(db, { achievementsVisibility: "private" });

    const body = await (await view(FRIEND)).json<Body>();
    expect(body.achievements).toBeNull();
  });
});
