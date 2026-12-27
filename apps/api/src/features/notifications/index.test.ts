import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import {
  notificationSettingsRoute,
  pushTokensRoute,
} from "@api/features/notifications";
import { friendRequests as friendRequestsRoute } from "@api/features/friend-requests";
import {
  activities,
  activityDigestDeliveries,
  blocks,
  friends,
  notificationSettings,
  pushTickets,
  pushTokens,
  users,
} from "@api/db/schema";
import type {
  ExpoPushClient,
  ExpoPushMessage,
  ExpoPushReceipt,
  ExpoPushTicket,
} from "./expoPush";
import { createExpoPushClient, EXPO_EXPERIENCE_ID } from "./expoPush";
import { registerPushToken } from "./repository";
import { buildDigestBody, sendFriendActivityDigests } from "./digest";
import { checkPushReceipts } from "./receipts";
import { sendFriendRequestPush } from "./friendRequestPush";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const ME = "user_push_me";
const tokenOf = (name: string) => `ExponentPushToken[${name}]`;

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
  app.route("/me/push-tokens", pushTokensRoute);
  app.route("/me/notification-settings", notificationSettingsRoute);
  app.route("/me/friend-requests", friendRequestsRoute);
  return app;
}

function signInAs(userId: string) {
  vi.mocked(getAuth).mockReturnValue({ userId } as ReturnType<typeof getAuth>);
}

function fakeClient(
  opts: {
    ticket?: (m: ExpoPushMessage, i: number) => ExpoPushTicket;
    receipts?: Record<string, ExpoPushReceipt>;
  } = {},
) {
  const sent: ExpoPushMessage[] = [];
  const client: ExpoPushClient = {
    async send(messages) {
      const start = sent.length;
      sent.push(...messages);
      return messages.map(
        (m, i) =>
          opts.ticket?.(m, start + i) ?? { status: "ok", id: `t${start + i}` },
      );
    },
    async getReceipts() {
      return opts.receipts ?? {};
    },
  };
  return { client, sent };
}

describe("プッシュ通知", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;
  const now = new Date("2026-12-14T11:00:00Z");

  async function seedUser(
    id: string,
    opts: { watchHistoryVisibility?: "public" | "friends" | "private" } = {},
  ) {
    await db.insert(users).values({
      id,
      username: id.replace("user_push_", ""),
      ...opts,
      createdAt: now,
      updatedAt: now,
    });
  }

  async function befriend(a: string, b: string) {
    await db.insert(friends).values([
      { userId: a, friendId: b, source: "request", createdAt: now },
      { userId: b, friendId: a, source: "request", createdAt: now },
    ]);
  }

  async function seedActivity(userId: string, hoursAgo: number) {
    await db.insert(activities).values({
      userId,
      type: "watch_status",
      createdAt: new Date(now.getTime() - hoursAgo * 60 * 60 * 1000),
    });
  }

  async function seedToken(userId: string, token: string) {
    await db.insert(pushTokens).values({
      token,
      userId,
      platform: "ios",
      createdAt: now,
      updatedAt: now,
    });
  }

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    signInAs(ME);
    await seedUser(ME);
  });

  describe("トークンの登録・削除 API", () => {
    it("登録したトークンを、別のユーザーが登録し直すとそのユーザーに付け替える", async () => {
      await seedUser("user_push_other");
      const app = buildApp();
      const put = (body: unknown) =>
        app.request(
          "/me/push-tokens",
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
          TEST_BINDINGS,
        );

      expect((await put({ token: tokenOf("a"), platform: "ios" })).status).toBe(
        200,
      );
      signInAs("user_push_other");
      expect((await put({ token: tokenOf("a"), platform: "ios" })).status).toBe(
        200,
      );

      const rows = await db.select().from(pushTokens);
      expect(rows).toEqual([
        expect.objectContaining({
          token: tokenOf("a"),
          userId: "user_push_other",
        }),
      ]);
    });

    it("Expo Push Token の形でない値は 400 にする", async () => {
      const res = await buildApp().request(
        "/me/push-tokens",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: "not-a-token", platform: "ios" }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
    });

    it("削除は自分のトークンだけを消す", async () => {
      await seedUser("user_push_other");
      await seedToken(ME, tokenOf("mine"));
      await seedToken("user_push_other", tokenOf("theirs"));
      const app = buildApp();
      for (const token of [tokenOf("mine"), tokenOf("theirs")]) {
        const res = await app.request(
          "/me/push-tokens",
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          },
          TEST_BINDINGS,
        );
        expect(res.status).toBe(200);
      }
      const rows = await db.select().from(pushTokens);
      expect(rows.map((r) => r.token)).toEqual([tokenOf("theirs")]);
    });

    it("退会で users の行が消えるとトークンも消える", async () => {
      await seedToken(ME, tokenOf("mine"));
      await db.delete(users);
      expect(await db.select().from(pushTokens)).toEqual([]);
    });
  });

  describe("通知の設定 API", () => {
    it("変えていなければすべてオン、渡した項目だけを変える", async () => {
      const app = buildApp();
      const get = await app.request(
        "/me/notification-settings",
        {},
        TEST_BINDINGS,
      );
      expect(await get.json()).toEqual({
        enabled: true,
        friendActivity: true,
        friendRequests: true,
      });

      const put = await app.request(
        "/me/notification-settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ friendActivity: false }),
        },
        TEST_BINDINGS,
      );
      expect(await put.json()).toEqual({
        enabled: true,
        friendActivity: false,
        friendRequests: true,
      });
      const again = await app.request(
        "/me/notification-settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: false }),
        },
        TEST_BINDINGS,
      );
      expect(await again.json()).toEqual({
        enabled: false,
        friendActivity: false,
        friendRequests: true,
      });
    });
  });

  describe("フレンドの活動のまとめ", () => {
    it("直近 24 時間のフレンドの活動を 1 通にまとめ、新しく活動した人の名前を先に出す", async () => {
      await seedUser("user_push_alice");
      await seedUser("user_push_bob");
      await befriend(ME, "user_push_alice");
      await befriend(ME, "user_push_bob");
      await seedActivity("user_push_alice", 5);
      await seedActivity("user_push_alice", 4);
      await seedActivity("user_push_bob", 1);
      await seedActivity("user_push_bob", 30);
      await seedToken(ME, tokenOf("me1"));
      await seedToken(ME, tokenOf("me2"));

      const { client, sent } = fakeClient();
      const result = await sendFriendActivityDigests(db, client, now);

      expect(result).toEqual({ recipients: 1, messages: 2, skipped: 0 });
      expect(sent.map((m) => m.to)).toEqual([tokenOf("me1"), tokenOf("me2")]);
      expect(sent[0]?.body).toBe(
        "bobさんとaliceさんが今日 3 件の記録を更新しました",
      );
      expect(await db.select().from(pushTickets)).toHaveLength(2);
    });

    it("同じ日に 2 回実行しても 2 通目は送らない", async () => {
      await seedUser("user_push_alice");
      await befriend(ME, "user_push_alice");
      await seedActivity("user_push_alice", 1);
      await seedToken(ME, tokenOf("me"));

      const { client, sent } = fakeClient();
      await sendFriendActivityDigests(db, client, now);
      await sendFriendActivityDigests(db, client, now);

      expect(sent).toHaveLength(1);
      expect(await db.select().from(activityDigestDeliveries)).toEqual([
        expect.objectContaining({ userId: ME, digestDate: "2026-12-14" }),
      ]);
    });

    it("ブロック関係・視聴履歴を非公開にしたフレンドの活動は数えず、設定でオフにした人には送らない", async () => {
      await seedUser("user_push_blocked");
      await seedUser("user_push_private", {
        watchHistoryVisibility: "private",
      });
      await seedUser("user_push_optout");
      await befriend(ME, "user_push_blocked");
      await befriend(ME, "user_push_private");
      await befriend("user_push_optout", "user_push_blocked");
      await db.insert(blocks).values({
        blockerId: "user_push_blocked",
        blockedId: ME,
        createdAt: now,
      });
      await seedActivity("user_push_blocked", 1);
      await seedActivity("user_push_private", 1);
      await seedToken(ME, tokenOf("me"));
      await seedToken("user_push_optout", tokenOf("optout"));
      await db.insert(notificationSettings).values({
        userId: "user_push_optout",
        enabled: true,
        friendActivity: false,
        friendRequests: true,
        updatedAt: now,
      });

      const { client, sent } = fakeClient();
      await sendFriendActivityDigests(db, client, now);

      expect(sent).toEqual([]);
    });

    it("送った時点で DeviceNotRegistered と返ったトークンは消す", async () => {
      await seedUser("user_push_alice");
      await befriend(ME, "user_push_alice");
      await seedActivity("user_push_alice", 1);
      await seedToken(ME, tokenOf("gone"));

      const { client } = fakeClient({
        ticket: () => ({
          status: "error",
          details: { error: "DeviceNotRegistered" },
        }),
      });
      await sendFriendActivityDigests(db, client, now);

      expect(await db.select().from(pushTokens)).toEqual([]);
    });

    it("文面は人数で言い方を変える", () => {
      expect(buildDigestBody({ actorNames: ["a"], activityCount: 1 })).toBe(
        "aさんが今日 1 件の記録を更新しました",
      );
      expect(
        buildDigestBody({ actorNames: ["a", "b", "c"], activityCount: 7 }),
      ).toBe("aさんたち 3 人が今日 7 件の記録を更新しました");
    });
  });

  describe("receipt の確認", () => {
    it("DeviceNotRegistered のトークンを消し、確認した ticket と 24 時間を過ぎた ticket を捨てる", async () => {
      await seedToken(ME, tokenOf("alive"));
      await seedToken(ME, tokenOf("gone"));
      const minutesAgo = (m: number) => new Date(now.getTime() - m * 60 * 1000);
      await db.insert(pushTickets).values([
        { ticketId: "ok", token: tokenOf("alive"), createdAt: minutesAgo(20) },
        { ticketId: "bad", token: tokenOf("gone"), createdAt: minutesAgo(20) },
        {
          ticketId: "fresh",
          token: tokenOf("alive"),
          createdAt: minutesAgo(5),
        },
        {
          ticketId: "pending",
          token: tokenOf("alive"),
          createdAt: minutesAgo(60),
        },
        {
          ticketId: "expired",
          token: tokenOf("alive"),
          createdAt: minutesAgo(25 * 60),
        },
      ]);

      const getReceipts = vi.fn(async () => ({
        ok: { status: "ok" } as const,
        bad: {
          status: "error",
          details: { error: "DeviceNotRegistered" },
        } as const,
      }));
      const result = await checkPushReceipts(
        db,
        { send: vi.fn(), getReceipts },
        now,
      );

      expect(getReceipts).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ checked: 4, removedTokens: 1 });
      expect((await db.select().from(pushTokens)).map((r) => r.token)).toEqual([
        tokenOf("alive"),
      ]);
      expect(
        (await db.select().from(pushTickets)).map((r) => r.ticketId).toSorted(),
      ).toEqual(["fresh", "pending"]);
    });
  });

  describe("フレンド申請・承認の通知", () => {
    it("申請を受けた人に送り、申請・承認の通知をオフにした人には送らない", async () => {
      await seedUser("user_push_alice");
      await seedToken("user_push_alice", tokenOf("alice"));

      const { client, sent } = fakeClient();
      await sendFriendRequestPush(
        db,
        client,
        { kind: "received", recipientId: "user_push_alice", actorId: ME },
        now,
      );
      expect(sent).toEqual([
        expect.objectContaining({
          to: tokenOf("alice"),
          body: "meさんからフレンド申請が届きました",
        }),
      ]);

      await db.insert(notificationSettings).values({
        userId: "user_push_alice",
        enabled: true,
        friendActivity: true,
        friendRequests: false,
        updatedAt: now,
      });
      await sendFriendRequestPush(
        db,
        client,
        { kind: "accepted", recipientId: "user_push_alice", actorId: ME },
        now,
      );
      expect(sent).toHaveLength(1);
    });

    it("申請 API は新しい申請のときだけ相手に送り、送信の失敗で申請を失敗させない", async () => {
      await seedUser("user_push_alice");
      await seedToken("user_push_alice", tokenOf("alice"));
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response("boom", { status: 500 }));
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const waits: Promise<unknown>[] = [];
      const ctx = {
        waitUntil: (p: Promise<unknown>) => waits.push(p),
        passThroughOnException: () => {},
        props: {},
      } as unknown as ExecutionContext;
      const app = buildApp();
      const send = () =>
        app.request(
          "/me/friend-requests",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: "user_push_alice" }),
          },
          TEST_BINDINGS,
          ctx,
        );

      const first = await send();
      expect(first.status).toBe(201);
      expect(await first.json()).not.toHaveProperty("created");
      expect((await send()).status).toBe(201);
      await Promise.all(waits);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("friend_request_push_failed"),
      );
      fetchSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });

  describe("Expo Push API クライアント（別プロジェクトのトークン）", () => {
    it("別プロジェクトのトークンが混ざって拒否されたら、それを外して送り直し、外したトークンは消す", async () => {
      await seedUser("user_push_alice");
      await befriend(ME, "user_push_alice");
      await seedActivity("user_push_alice", 1);
      await seedToken(ME, tokenOf("ours"));
      await seedToken(ME, tokenOf("foreign"));
      const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
        const batch = JSON.parse(init?.body as string) as { to: string }[];
        if (batch.length > 1) {
          return Response.json(
            {
              errors: [
                {
                  code: "PUSH_TOO_MANY_EXPERIENCE_IDS",
                  details: {
                    [EXPO_EXPERIENCE_ID]: [tokenOf("ours")],
                    "@someone/other": [tokenOf("foreign")],
                  },
                },
              ],
            },
            { status: 400 },
          );
        }
        return Response.json({ data: [{ status: "ok", id: "t1" }] });
      });

      await sendFriendActivityDigests(
        db,
        createExpoPushClient({ fetch: fetchMock }),
        now,
      );

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect((await db.select().from(pushTokens)).map((r) => r.token)).toEqual([
        tokenOf("ours"),
      ]);
    });

    it("1 人のトークンは新しい 10 件までに抑える", async () => {
      for (let i = 0; i < 12; i++) {
        await registerPushToken(
          db,
          ME,
          { token: tokenOf(String(i)), platform: "ios" },
          new Date(now.getTime() + i * 1000),
        );
      }
      const tokens = (await db.select().from(pushTokens)).map((r) => r.token);
      expect(tokens).toHaveLength(10);
      expect(tokens).not.toContain(tokenOf("0"));
      expect(tokens).not.toContain(tokenOf("1"));
    });
  });

  describe("Expo Push API クライアント", () => {
    it("100 件ずつに分けて送る", async () => {
      const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
        const batch = JSON.parse(init?.body as string) as unknown[];
        return Response.json({
          data: batch.map((_, i) => ({ status: "ok", id: String(i) })),
        });
      });
      const client = createExpoPushClient({
        accessToken: "secret",
        fetch: fetchMock,
      });
      const tickets = await client.send(
        Array.from({ length: 250 }, (_, i) => ({
          to: tokenOf(String(i)),
          title: "t",
          body: "b",
        })),
      );
      expect(tickets).toHaveLength(250);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
        Authorization: "Bearer secret",
      });
    });
  });
});
