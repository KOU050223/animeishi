import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { friends } from "@api/features/friends";
import {
  issueOfflineExchangeToken,
  issueQrExchangeToken,
  OFFLINE_EXCHANGE_TOKEN_TTL_SEC,
  QR_EXCHANGE_TOKEN_TTL_SEC,
} from "@api/features/friends/qrExchangeToken";
import {
  users,
  friends as friendsTable,
  exchangeRecords as exchangeRecordsTable,
  activities,
  annictWorks,
  blocks,
} from "@api/db/schema";
import { currentAnnictSeason } from "@api/lib/annict/client";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_A = "user_friendA001";
const USER_B = "user_friendB002";

type TestEnv = {
  Bindings: {
    DB: D1Database;
    AVATARS: R2Bucket;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
    QR_TOKEN_SECRET: string;
  };
  Variables: {
    clerkUserId: string;
  };
};

const TEST_BINDINGS = {
  DB: env.DB,
  AVATARS: env.AVATARS,
  CLERK_SECRET_KEY: "test_clerk_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
  QR_TOKEN_SECRET: "test_qr_secret",
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/me/friends", friends);
  return app;
}

function signInAs(userId: string) {
  vi.mocked(getAuth).mockReturnValue({
    userId,
  } as ReturnType<typeof getAuth>);
}

async function qrTokenFor(userId: string, skewSec = 0): Promise<string> {
  const { token } = await issueQrExchangeToken(
    TEST_BINDINGS.QR_TOKEN_SECRET,
    userId,
    Math.floor(Date.now() / 1000) + skewSec,
  );
  return token;
}

async function offlineTokenFor(userId: string, skewSec = 0): Promise<string> {
  const { token } = await issueOfflineExchangeToken(
    TEST_BINDINGS.QR_TOKEN_SECRET,
    userId,
    Math.floor(Date.now() / 1000) + skewSec,
  );
  return token;
}

async function postFriend(
  app: ReturnType<typeof buildApp>,
  friendId: string,
  body: Record<string, unknown> = {},
) {
  const qrToken =
    (body.qrToken as string | undefined) ?? (await qrTokenFor(friendId));
  return app.request(
    "/me/friends",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendId, qrToken, ...body }),
    },
    TEST_BINDINGS,
  );
}

async function cleanR2() {
  const prefixes = ["meishi-assets/", "exchange-card-snapshots/", "avatars/"];
  for (const prefix of prefixes) {
    const listed = await env.AVATARS.list({ prefix });
    if (listed.objects.length > 0) {
      await env.AVATARS.delete(listed.objects.map((o) => o.key));
    }
  }
}

describe("フレンド API", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    await cleanR2();

    const now = new Date();
    await db.insert(users).values([
      {
        id: USER_A,
        username: "ユーザーA",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: USER_B,
        username: "ユーザーB",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  });

  describe("認証なし", () => {
    it("GET /me/friends: 401 を返す", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );

      const app = buildApp();
      const res = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(401);
    });
  });

  describe("認証あり", () => {
    beforeEach(() => {
      signInAs(USER_A);
    });

    it("GET /me/friends: 初期状態は空配列", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<unknown[]>();
      expect(body).toEqual([]);
    });

    it("POST /me/friends: フレンドを追加できる", async () => {
      const app = buildApp();
      const res = await postFriend(app, USER_B);

      expect(res.status).toBe(201);
      const body = await res.json<{ friendId: string }>();
      expect(body.friendId).toBe(USER_B);
    });

    it("POST /me/friends: 双方向で登録される（A→B 追加時に B→A も登録）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const resA = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const bodyA = await resA.json<{ friendId: string }[]>();
      expect(bodyA).toHaveLength(1);
      expect(bodyA[0]?.friendId).toBe(USER_B);

      signInAs(USER_B);
      const resB = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const bodyB = await resB.json<{ friendId: string }[]>();
      expect(bodyB).toHaveLength(1);
      expect(bodyB[0]?.friendId).toBe(USER_A);
    });

    it("GET /me/friends: 相手のプロフィール情報が含まれる", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const res = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const body = await res.json<{ username: string }[]>();
      expect(body[0]?.username).toBe("ユーザーB");
    });

    it("POST /me/friends: 重複追加しても成功する（冪等）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      const res = await postFriend(app, USER_B);
      expect(res.status).toBe(201);

      const getRes = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const body = await getRes.json<unknown[]>();
      expect(body).toHaveLength(1);
    });

    it("POST /me/friends: 対面 QR の即時成立は source に 'qr' を記録する", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const rows = await db.query.friends.findMany();
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.source === "qr")).toBe(true);
    });

    it("POST /me/friends: 初回交換の記録が両方向に作られる（場所・イベントは空）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const records = await db.query.exchangeRecords.findMany();
      expect(records).toHaveLength(2);
      const recordForA = records.find((r) => r.ownerId === USER_A);
      const recordForB = records.find((r) => r.ownerId === USER_B);
      expect(recordForA?.friendId).toBe(USER_B);
      expect(recordForB?.friendId).toBe(USER_A);
      const friendRows = await db.query.friends.findMany();
      expect(recordForA?.metAt.getTime()).toBe(
        friendRows[0]?.createdAt.getTime(),
      );
      expect(records.every((r) => r.source === "qr")).toBe(true);
      expect(records.every((r) => r.placeName === null)).toBe(true);
      expect(records.every((r) => r.eventName === null)).toBe(true);
      expect(records.every((r) => r.cardSnapshotKey === null)).toBe(true);
    });

    it("POST /me/friends: 初回交換で相手の公開スナップショットが各 owner 専用にコピーされる", async () => {
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([9, 9, 9]),
      );
      const app = buildApp();
      await postFriend(app, USER_B);

      const records = await db.query.exchangeRecords.findMany();
      const recordForA = records.find((r) => r.ownerId === USER_A)!;
      const recordForB = records.find((r) => r.ownerId === USER_B)!;
      expect(recordForA.cardSnapshotKey).toMatch(
        /^exchange-card-snapshots\/user_friendA001\//,
      );
      expect(recordForB.cardSnapshotKey).toBeNull();

      const copied = await env.AVATARS.get(recordForA.cardSnapshotKey!);
      expect(copied).not.toBeNull();
      expect(new Uint8Array(await copied!.arrayBuffer())).toEqual(
        new Uint8Array([9, 9, 9]),
      );
    });

    it("POST /me/friends: 相手が非公開なら残存する公開スナップショットはコピーしない", async () => {
      await db
        .update(users)
        .set({ isPublic: false })
        .where(eq(users.id, USER_B));
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([9, 9, 9]),
      );
      const app = buildApp();
      await postFriend(app, USER_B);

      const records = await db.query.exchangeRecords.findMany();
      expect(records.every((r) => r.cardSnapshotKey === null)).toBe(true);
      const listed = await env.AVATARS.list({
        prefix: "exchange-card-snapshots/",
      });
      expect(listed.objects).toHaveLength(0);
    });

    it("POST /me/friends: 既フレンドとの QR 再交換は別日なら再会の記録が両方向に積まれる", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      await db
        .update(exchangeRecordsTable)
        .set({ metAt: yesterday })
        .where(eq(exchangeRecordsTable.friendId, USER_B));
      await db
        .update(exchangeRecordsTable)
        .set({ metAt: yesterday })
        .where(eq(exchangeRecordsTable.friendId, USER_A));

      const res = await postFriend(app, USER_B);
      expect(res.status).toBe(201);
      const body = await res.json<{ meetingCount: number }>();
      expect(body.meetingCount).toBe(2);

      const records = await db.query.exchangeRecords.findMany();
      const recordsForA = records.filter((r) => r.ownerId === USER_A);
      expect(recordsForA).toHaveLength(2);
      expect(records.filter((r) => r.ownerId === USER_B)).toHaveLength(2);
    });

    it("POST /me/friends: 同日の QR 再交換は記録を増やさない（1 回にまとめる）", async () => {
      const app = buildApp();
      const first = await (
        await postFriend(app, USER_B)
      ).json<{
        recordId: number;
      }>();
      const res = await postFriend(app, USER_B);
      expect(res.status).toBe(201);
      const body = await res.json<{
        meetingCount: number;
        recordId: number;
      }>();
      expect(body.meetingCount).toBe(1);
      expect(body.recordId).toBe(first.recordId);
      expect(await db.query.exchangeRecords.findMany()).toHaveLength(2);
    });

    it("POST /me/friends: UTC の日付をまたぐ JST 同日の QR 再交換はまとめる（JST 8:59 → 9:00）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      const before9am = new Date("2026-11-21T23:59:00Z");
      await db
        .update(exchangeRecordsTable)
        .set({ metAt: before9am })
        .where(eq(exchangeRecordsTable.friendId, USER_B));
      await db
        .update(exchangeRecordsTable)
        .set({ metAt: before9am })
        .where(eq(exchangeRecordsTable.friendId, USER_A));

      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-11-22T00:00:00Z"));
        const res = await postFriend(app, USER_B);
        expect(res.status).toBe(201);
        const body = await res.json<{ meetingCount: number }>();
        expect(body.meetingCount).toBe(1);
        expect(await db.query.exchangeRecords.findMany()).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it("DELETE /me/friends/:friendId: フレンド解除で名刺コピーの R2 オブジェクトも消える", async () => {
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([9, 9, 9]),
      );
      const app = buildApp();
      await postFriend(app, USER_B);
      const records = await db.query.exchangeRecords.findMany();
      const copyKey = records.find(
        (r) => r.ownerId === USER_A,
      )!.cardSnapshotKey!;
      expect(await env.AVATARS.get(copyKey)).not.toBeNull();

      await app.request(
        `/me/friends/${USER_B}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );

      expect(await db.query.exchangeRecords.findMany()).toHaveLength(0);
      expect(await env.AVATARS.get(copyKey)).toBeNull();
    });

    it("POST /me/friends: 冪等の再 POST では記録を増やさない", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await postFriend(app, USER_B);

      expect(await db.query.exchangeRecords.findMany()).toHaveLength(2);
    });

    it("POST /me/friends: scannedAt が 24h 以内なら met_at に採用する", async () => {
      const app = buildApp();
      const scannedAt = new Date(
        Math.floor(Date.now() / 1000) * 1000 - 60 * 60 * 1000,
      );
      await postFriend(app, USER_B, { scannedAt: scannedAt.toISOString() });

      const records = await db.query.exchangeRecords.findMany();
      expect(records).toHaveLength(2);
      expect(
        records.every((r) => r.metAt.getTime() === scannedAt.getTime()),
      ).toBe(true);
    });

    it("POST /me/friends: 未来の scannedAt は成立時刻に倒す", async () => {
      const app = buildApp();
      await postFriend(app, USER_B, {
        scannedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });

      const records = await db.query.exchangeRecords.findMany();
      const friendRows = await db.query.friends.findMany();
      expect(records).toHaveLength(2);
      expect(records[0]?.metAt.getTime()).toBe(
        friendRows[0]?.createdAt.getTime(),
      );
    });

    it("POST /me/friends: ot の有効期限より古い scannedAt は成立時刻に倒す", async () => {
      const app = buildApp();
      await postFriend(app, USER_B, {
        scannedAt: new Date(
          Date.now() - (OFFLINE_EXCHANGE_TOKEN_TTL_SEC + 60) * 1000,
        ).toISOString(),
      });

      const records = await db.query.exchangeRecords.findMany();
      const friendRows = await db.query.friends.findMany();
      expect(records).toHaveLength(2);
      expect(records[0]?.metAt.getTime()).toBe(
        friendRows[0]?.createdAt.getTime(),
      );
    });

    it("POST /me/friends: 解釈できない scannedAt は成立時刻に倒す", async () => {
      const app = buildApp();
      await postFriend(app, USER_B, { scannedAt: "not-a-date" });

      const records = await db.query.exchangeRecords.findMany();
      const friendRows = await db.query.friends.findMany();
      expect(records).toHaveLength(2);
      expect(records[0]?.metAt.getTime()).toBe(
        friendRows[0]?.createdAt.getTime(),
      );
    });

    it("POST /me/friends: 既フレンドとの QR 再交換でも scannedAt が met_at に採用される", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      const old = new Date("2026-01-01T00:00:00Z");
      await db
        .update(exchangeRecordsTable)
        .set({ metAt: old })
        .where(eq(exchangeRecordsTable.friendId, USER_B));
      await db
        .update(exchangeRecordsTable)
        .set({ metAt: old })
        .where(eq(exchangeRecordsTable.friendId, USER_A));

      const scannedAt = new Date(
        Math.floor(Date.now() / 1000) * 1000 - 60 * 60 * 1000,
      );
      const res = await postFriend(app, USER_B, {
        scannedAt: scannedAt.toISOString(),
      });
      expect(res.status).toBe(201);

      const records = await db.query.exchangeRecords.findMany();
      const reunionRecords = records.filter(
        (r) => r.metAt.getTime() !== old.getTime(),
      );
      expect(reunionRecords).toHaveLength(2);
      expect(
        reunionRecords.every((r) => r.metAt.getTime() === scannedAt.getTime()),
      ).toBe(true);
    });

    it("POST /me/friends: friends 行と初回記録が先行していれば記録は増えない", async () => {
      const now = new Date();
      await db.insert(friendsTable).values({
        userId: USER_A,
        friendId: USER_B,
        source: "qr",
        createdAt: now,
      });
      await db.insert(exchangeRecordsTable).values({
        ownerId: USER_A,
        friendId: USER_B,
        source: "qr",
        metAt: now,
        createdAt: now,
        updatedAt: now,
      });

      const app = buildApp();
      await postFriend(app, USER_B);

      const records = await db.query.exchangeRecords.findMany();
      expect(records.filter((r) => r.ownerId === USER_A)).toHaveLength(1);
    });

    it("DELETE /me/friends/:friendId: フレンド解除で両方向の交換記録が消える", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      expect(await db.query.exchangeRecords.findMany()).toHaveLength(2);

      await app.request(
        `/me/friends/${USER_B}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );
      expect(await db.query.exchangeRecords.findMany()).toHaveLength(0);
    });

    it("POST /me/friends: 自分自身を追加しようとすると 400", async () => {
      const app = buildApp();
      const res = await postFriend(app, USER_A);

      expect(res.status).toBe(400);
    });

    it("POST /me/friends: 存在しないユーザーは 404", async () => {
      const app = buildApp();
      const res = await postFriend(app, "user_nonexistent", {
        qrToken: await qrTokenFor("user_nonexistent"),
      });

      expect(res.status).toBe(404);
    });

    it("POST /me/friends: friendId が無い場合は 400", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(400);
    });

    it("DELETE /me/friends/:friendId: 双方向で削除できる", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const delRes = await app.request(
        `/me/friends/${USER_B}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );
      expect(delRes.status).toBe(200);

      const resA = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(await resA.json()).toHaveLength(0);

      signInAs(USER_B);
      const resB = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(await resB.json()).toHaveLength(0);
    });

    it("GET /me/friends: 交換経路（source）と名刺スナップショット URL を含む（名刺帳。issue #659）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([1, 2, 3]),
        { customMetadata: { version: "v1" } },
      );

      const res = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const body = await res.json<
        {
          friendId: string;
          source: string | null;
          meishiSnapshotUrl: string | null;
        }[]
      >();
      expect(body[0]?.source).toBe("qr");
      expect(body[0]?.meishiSnapshotUrl).toContain(
        `/me/meishi-assets/meishi-assets/${USER_B}/public-snapshot.png`,
      );
    });

    it("GET /me/friends: スナップショット未作成の相手は meishiSnapshotUrl が null", async () => {
      await env.AVATARS.delete(`meishi-assets/${USER_B}/public-snapshot.png`);
      const app = buildApp();
      await postFriend(app, USER_B);

      const res = await app.request(
        "/me/friends",
        { method: "GET" },
        TEST_BINDINGS,
      );
      const body = await res.json<
        {
          meishiSnapshotUrl: string | null;
        }[]
      >();
      expect(body[0]?.meishiSnapshotUrl).toBeNull();
    });
  });

  describe("私用メモ", () => {
    beforeEach(() => {
      signInAs(USER_A);
    });

    function putNote(
      app: ReturnType<typeof buildApp>,
      friendId: string,
      body: string,
    ) {
      return app.request(
        `/me/friends/${friendId}/note`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
        TEST_BINDINGS,
      );
    }

    function getNote(app: ReturnType<typeof buildApp>, friendId: string) {
      return app.request(
        `/me/friends/${friendId}/note`,
        { method: "GET" },
        TEST_BINDINGS,
      );
    }

    it("メモ未作成なら body/updatedAt は null", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const res = await getNote(app, USER_B);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ body: null, updatedAt: null });
    });

    it("メモを保存・取得・上書きできる", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const put = await putNote(app, USER_B, "コミケで会った人");
      expect(put.status).toBe(200);
      const saved = await put.json<{ body: string; updatedAt: string }>();
      expect(saved.body).toBe("コミケで会った人");
      expect(saved.updatedAt).not.toBeNull();

      const got = await (
        await getNote(app, USER_B)
      ).json<{
        body: string;
        updatedAt: string;
      }>();
      expect(got.body).toBe("コミケで会った人");

      const put2 = await putNote(app, USER_B, "2 回目も会った");
      const updated = await put2.json<{ body: string }>();
      expect(updated.body).toBe("2 回目も会った");
      const got2 = await (
        await getNote(app, USER_B)
      ).json<{
        body: string;
      }>();
      expect(got2.body).toBe("2 回目も会った");
    });

    it("相手には自分のメモが見えない（相手が取れるのは自分のメモだけ）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await putNote(app, USER_B, "A だけのメモ");

      signInAs(USER_B);
      const resB = await getNote(app, USER_A);
      expect(resB.status).toBe(200);
      expect(await resB.json()).toEqual({ body: null, updatedAt: null });

      await putNote(app, USER_A, "B だけのメモ");
      signInAs(USER_A);
      const resA = await getNote(app, USER_B);
      const noteA = await resA.json<{ body: string; updatedAt: string }>();
      expect(noteA.body).toBe("A だけのメモ");
      expect(noteA.updatedAt).not.toBeNull();
    });

    it("501 文字以上は 400", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);

      const res = await putNote(app, USER_B, "あ".repeat(501));
      expect(res.status).toBe(400);
    });

    it("空文字・空白のみの PUT はメモを消す", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await putNote(app, USER_B, "消す前のメモ");

      const res = await putNote(app, USER_B, "  ");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ body: null, updatedAt: null });
      expect(await (await getNote(app, USER_B)).json()).toEqual({
        body: null,
        updatedAt: null,
      });
      expect(await db.query.friendNotes.findMany()).toHaveLength(0);
    });

    it("フレンドでない相手のメモは GET/PUT とも 404（存在も漏らさない）", async () => {
      const app = buildApp();
      const USER_C = "user_friendC003";
      const now = new Date();
      await db.insert(users).values({
        id: USER_C,
        username: "ユーザーC",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      });

      expect((await getNote(app, USER_C)).status).toBe(404);
      expect((await putNote(app, USER_C, "メモ")).status).toBe(404);
      expect((await getNote(app, "user_nonexistent")).status).toBe(404);
    });

    it("フレンドを解除すると両方向のメモが消える（解除で消す方針）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await putNote(app, USER_B, "A→B のメモ");
      signInAs(USER_B);
      await putNote(app, USER_A, "B→A のメモ");
      expect(await db.query.friendNotes.findMany()).toHaveLength(2);

      signInAs(USER_A);
      await app.request(
        `/me/friends/${USER_B}`,
        { method: "DELETE" },
        TEST_BINDINGS,
      );

      expect(await db.query.friendNotes.findMany()).toHaveLength(0);
      expect((await getNote(app, USER_B)).status).toBe(404);
    });

    it("未認証は 401", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
      const app = buildApp();
      expect((await getNote(app, USER_B)).status).toBe(401);
    });
  });

  describe("相手の近況", () => {
    const WORK_ID = 12345;

    type UpdatesBody = {
      items: {
        id: number | null;
        type: string;
        createdAt: string;
        work: {
          annictWorkId: number;
          title: string;
          titleEn: string | null;
          hostedImageUrl: string | null;
        } | null;
        meta: Record<string, unknown> | null;
      }[];
    };

    beforeEach(async () => {
      signInAs(USER_A);
      const now = new Date();
      await db.insert(annictWorks).values({
        annictWorkId: WORK_ID,
        title: "テストアニメ",
        titleEn: "Test Anime",
        seasonName: currentAnnictSeason(),
        updatedAt: now,
      });
      await env.AVATARS.delete(`meishi-assets/${USER_B}/public-snapshot.png`);
    });

    function getUpdates(app: ReturnType<typeof buildApp>, friendId: string) {
      return app.request(
        `/me/friends/${friendId}/updates`,
        { method: "GET" },
        TEST_BINDINGS,
      );
    }

    async function addActivity(input: {
      userId: string;
      type: "watch_status" | "favorite_added" | "tier_list_created";
      annictWorkId?: number;
      meta?: Record<string, unknown>;
      createdAt?: Date;
    }) {
      await db.insert(activities).values({
        userId: input.userId,
        type: input.type,
        annictWorkId: input.annictWorkId ?? null,
        meta: input.meta ? JSON.stringify(input.meta) : null,
        createdAt: input.createdAt ?? new Date(),
      });
    }

    it("フレンドの活動を新しい順に返す（作品情報・meta 付き）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      const base = Date.now();
      await addActivity({
        userId: USER_B,
        type: "favorite_added",
        annictWorkId: WORK_ID,
        createdAt: new Date(base - 1000),
      });
      await addActivity({
        userId: USER_B,
        type: "watch_status",
        annictWorkId: WORK_ID,
        meta: { state: "WATCHING" },
        createdAt: new Date(base),
      });

      const res = await getUpdates(app, USER_B);
      expect(res.status).toBe(200);
      const body = await res.json<UpdatesBody>();
      expect(body.items).toHaveLength(2);
      expect(body.items[0]?.type).toBe("watch_status");
      expect(body.items[0]?.work?.title).toBe("テストアニメ");
      expect(body.items[0]?.work?.hostedImageUrl).toContain(
        `/images/works/${WORK_ID}`,
      );
      expect(body.items[0]?.meta).toEqual({ state: "WATCHING" });
      expect(body.items[1]?.type).toBe("favorite_added");
    });

    it("今期以外の作品の watch_status は出さない（推しの変更は出す）", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      const PAST_WORK_ID = 99999;
      await db.insert(annictWorks).values({
        annictWorkId: PAST_WORK_ID,
        title: "過去アニメ",
        seasonName: "2000-winter",
        updatedAt: new Date(),
      });
      await addActivity({
        userId: USER_B,
        type: "watch_status",
        annictWorkId: PAST_WORK_ID,
        meta: { state: "WATCHING" },
      });
      await addActivity({
        userId: USER_B,
        type: "favorite_added",
        annictWorkId: PAST_WORK_ID,
      });

      const body = await (await getUpdates(app, USER_B)).json<UpdatesBody>();
      expect(body.items.map((item) => item.type)).toEqual(["favorite_added"]);
    });

    it("tier_list_* の活動は近況に含めない", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await addActivity({
        userId: USER_B,
        type: "tier_list_created",
        meta: { kind: "season", title: "春アニメ Tier" },
      });
      await addActivity({
        userId: USER_B,
        type: "favorite_added",
        annictWorkId: WORK_ID,
      });

      const body = await (await getUpdates(app, USER_B)).json<UpdatesBody>();
      expect(body.items).toHaveLength(1);
      expect(body.items[0]?.type).toBe("favorite_added");
    });

    it("公開スナップショットがあれば撮り直し時刻の meishi_updated を含む", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([1, 2, 3]),
      );

      const body = await (await getUpdates(app, USER_B)).json<UpdatesBody>();
      const meishi = body.items.find((item) => item.type === "meishi_updated");
      expect(meishi).toBeDefined();
      expect(Date.now() - Date.parse(meishi?.createdAt ?? "")).toBeLessThan(
        60_000,
      );
    });

    it("活動と名刺更新は時系列の新しい順に並ぶ", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await addActivity({
        userId: USER_B,
        type: "favorite_added",
        annictWorkId: WORK_ID,
        createdAt: new Date(Date.now() - 60_000),
      });
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([1, 2, 3]),
      );

      const body = await (await getUpdates(app, USER_B)).json<UpdatesBody>();
      expect(body.items.map((item) => item.type)).toEqual([
        "meishi_updated",
        "favorite_added",
      ]);
    });

    it("フレンドでない相手の近況は 404（存在も漏らさない）", async () => {
      const app = buildApp();
      await addActivity({
        userId: USER_B,
        type: "favorite_added",
        annictWorkId: WORK_ID,
      });

      expect((await getUpdates(app, USER_B)).status).toBe(404);
      expect((await getUpdates(app, "user_nonexistent")).status).toBe(404);
    });

    it("非公開（is_public=false）の相手の近況は返さない", async () => {
      const app = buildApp();
      await postFriend(app, USER_B);
      await db
        .update(users)
        .set({ isPublic: false })
        .where(eq(users.id, USER_B));
      await addActivity({
        userId: USER_B,
        type: "favorite_added",
        annictWorkId: WORK_ID,
      });
      await env.AVATARS.put(
        `meishi-assets/${USER_B}/public-snapshot.png`,
        new Uint8Array([1, 2, 3]),
      );

      const res = await getUpdates(app, USER_B);
      expect(res.status).toBe(200);
      const body = await res.json<UpdatesBody>();
      expect(body.items).toEqual([]);
    });

    it("ブロック関係にある相手の近況は 404", async () => {
      const app = buildApp();
      const now = new Date();
      await db.insert(friendsTable).values([
        { userId: USER_A, friendId: USER_B, createdAt: now },
        { userId: USER_B, friendId: USER_A, createdAt: now },
      ]);
      await db.insert(blocks).values({
        blockerId: USER_A,
        blockedId: USER_B,
        createdAt: now,
      });

      expect((await getUpdates(app, USER_B)).status).toBe(404);
    });

    it("未認証は 401", async () => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
      const app = buildApp();
      expect((await getUpdates(app, USER_B)).status).toBe(401);
    });
  });

  describe("QR 交換トークン", () => {
    beforeEach(() => {
      signInAs(USER_A);
    });

    it("GET /me/friends/qr-token: 認証ユーザー紐づきのトークンを発行する", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/friends/qr-token",
        { method: "GET" },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(200);
      const body = await res.json<{
        token: string;
        expiresAt: number;
        offlineToken: string;
        offlineExpiresAt: number;
      }>();
      expect(body.token.split(".")).toHaveLength(2);
      expect(body.expiresAt).toBeGreaterThan(Date.now() / 1000);
      expect(body.offlineToken.split(".")).toHaveLength(2);
      expect(body.offlineExpiresAt).toBeGreaterThan(
        Date.now() / 1000 + OFFLINE_EXCHANGE_TOKEN_TTL_SEC - 60,
      );

      signInAs(USER_B);
      const post = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ friendId: USER_A, qrToken: body.token }),
        },
        TEST_BINDINGS,
      );
      expect(post.status).toBe(201);
    });

    it("POST /me/friends: qrToken 無しは 403（qr_exchange_required）", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ friendId: USER_B }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(403);
      const body = await res.json<{ code?: string }>();
      expect(body.code).toBe("qr_exchange_required");
    });

    it("POST /me/friends: Clerk の鍵で署名したトークンは受け付けない（QR_TOKEN_SECRET で検証する）", async () => {
      const app = buildApp();
      const { token } = await issueQrExchangeToken(
        TEST_BINDINGS.CLERK_SECRET_KEY,
        USER_B,
      );
      const res = await postFriend(app, USER_B, { qrToken: token });
      expect(res.status).toBe(403);
    });

    it("POST /me/friends: 改ざん・他人宛のトークンは 403", async () => {
      const app = buildApp();
      const othersToken = await qrTokenFor(USER_A);
      const res = await postFriend(app, USER_B, {
        qrToken: `${othersToken}x`,
      });
      expect(res.status).toBe(403);

      const res2 = await postFriend(app, USER_B, {
        qrToken: await qrTokenFor(USER_A),
      });
      expect(res2.status).toBe(403);
    });

    it("POST /me/friends: 期限切れトークンは 403", async () => {
      const app = buildApp();
      const res = await postFriend(app, USER_B, {
        qrToken: await qrTokenFor(USER_B, -(QR_EXCHANGE_TOKEN_TTL_SEC + 60)),
      });

      expect(res.status).toBe(403);
      const body = await res.json<{ code?: string }>();
      expect(body.code).toBe("qr_exchange_required");
    });

    it("POST /me/friends: offlineToken だけでも即時成立する", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            friendId: USER_B,
            offlineToken: await offlineTokenFor(USER_B),
          }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(201);
      const body = await res.json<{ friendId: string }>();
      expect(body.friendId).toBe(USER_B);
    });

    it("POST /me/friends: 期限切れの offlineToken は 403", async () => {
      const app = buildApp();
      const res = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            friendId: USER_B,
            offlineToken: await offlineTokenFor(
              USER_B,
              -(OFFLINE_EXCHANGE_TOKEN_TTL_SEC + 60),
            ),
          }),
        },
        TEST_BINDINGS,
      );

      expect(res.status).toBe(403);
      const body = await res.json<{ code?: string }>();
      expect(body.code).toBe("qr_exchange_required");
    });

    it("POST /me/friends: qt を offlineToken に、ot を qrToken に入れても弾く", async () => {
      const app = buildApp();
      const asOffline = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            friendId: USER_B,
            offlineToken: await qrTokenFor(USER_B),
          }),
        },
        TEST_BINDINGS,
      );
      expect(asOffline.status).toBe(403);

      const asQr = await app.request(
        "/me/friends",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            friendId: USER_B,
            qrToken: await offlineTokenFor(USER_B),
          }),
        },
        TEST_BINDINGS,
      );
      expect(asQr.status).toBe(403);
      const body = await asQr.json<{ code?: string }>();
      expect(body.code).toBe("qr_exchange_required");
    });
  });
});
