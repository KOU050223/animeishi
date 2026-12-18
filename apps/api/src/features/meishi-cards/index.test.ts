import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { MEISHI_MAX_CARDS, type MeishiDocument } from "@animeishi/shared";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import {
  meishiCardsRoute,
  meishiDefaultRoute,
} from "@api/features/meishi-cards";
import { me } from "@api/features/me";
import { meishiCards, users } from "@api/db/schema";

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

const USER_A = "user_meishi_a";
const USER_B = "user_meishi_b";

type TestEnv = {
  Bindings: {
    DB: D1Database;
    AVATARS: R2Bucket;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
  };
  Variables: { clerkUserId: string };
};

const testBindings = () => ({
  DB: env.DB,
  AVATARS: env.AVATARS,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
});

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/me", me);
  app.route("/me/meishi-cards", meishiCardsRoute);
  app.route("/me/meishi-default", meishiDefaultRoute);
  return app;
}

function sampleDoc(color = "#ffffff"): MeishiDocument {
  return {
    version: 1,
    canvas: {
      aspectRatio: 1.6,
      background: { kind: "solid", color },
    },
    elements: [
      {
        id: "el-1",
        type: "text",
        transform: { x: 0.1, y: 0.1, width: 0.5, height: 0.15, rotation: 0 },
        text: "テスト",
        source: "username",
        fontSize: 20,
        fontFamily: "notoSansJp",
        fontWeight: "bold",
        fontStyle: "normal",
        color: "#111827",
        align: "left",
      },
    ],
  };
}

type CardDto = {
  id: string;
  name: string;
  document: MeishiDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

describe("名刺同期 API (/me/meishi-cards, /me/meishi-default)", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  function asUser(userId: string) {
    vi.mocked(getAuth).mockReturnValue({
      userId,
    } as ReturnType<typeof getAuth>);
  }

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    clerkUsers.getUser.mockReset();
    clerkUsers.deleteUser.mockReset().mockResolvedValue({});
    const now = new Date();
    await db.insert(users).values([
      {
        id: USER_A,
        username: "UserA",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: USER_B,
        username: "UserB",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    asUser(USER_A);
  });

  it("未認証リクエストは 401 を返す", async () => {
    vi.mocked(getAuth).mockReturnValue(
      null as unknown as ReturnType<typeof getAuth>,
    );
    const app = buildApp();
    const res = await app.request("/me/meishi-cards", {}, testBindings());
    expect(res.status).toBe(401);
  });

  it("作成・更新・取得・updatedAt 降順ソートが正しく動く", async () => {
    const app = buildApp();

    const emptyRes = await app.request("/me/meishi-cards", {}, testBindings());
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ cards: [], defaultCardId: null });

    const create1 = await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "名刺 1",
          document: sampleDoc("#ffffff"),
        }),
      },
      testBindings(),
    );
    expect(create1.status).toBe(201);
    const created1 = await create1.json<{ card: CardDto }>();
    expect(created1.card.revision).toBe(1);

    // 確実に updated_at が異なるよう直接古い時刻へ更新して並び順を検証する
    await db
      .update(meishiCards)
      .set({ updatedAt: new Date(1_000_000) })
      .where(eq(meishiCards.id, "card-1"));

    const create2 = await app.request(
      "/me/meishi-cards/card-2",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "名刺 2",
          document: sampleDoc("#111827"),
        }),
      },
      testBindings(),
    );
    expect(create2.status).toBe(201);

    const list1 = await app.request("/me/meishi-cards", {}, testBindings());
    const list1Body = await list1.json<{
      cards: CardDto[];
      defaultCardId: string | null;
    }>();
    expect(list1Body.cards.map((c) => c.id)).toEqual(["card-2", "card-1"]);

    // card-1 を更新すると revision が 2 になり先頭に上がる
    const update1 = await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "名刺 1 更新",
          document: sampleDoc("#ef4444"),
          baseRevision: 1,
        }),
      },
      testBindings(),
    );
    expect(update1.status).toBe(200);
    const updated1 = await update1.json<{ card: CardDto }>();
    expect(updated1.card.revision).toBe(2);
    expect(updated1.card.name).toBe("名刺 1 更新");

    await db
      .update(meishiCards)
      .set({ updatedAt: new Date(Date.now() + 10_000) })
      .where(eq(meishiCards.id, "card-1"));

    const list2 = await app.request("/me/meishi-cards", {}, testBindings());
    const list2Body = await list2.json<{ cards: CardDto[] }>();
    expect(list2Body.cards.map((c) => c.id)).toEqual(["card-1", "card-2"]);
  });

  it("複合主キー (user_id, id) により異なるユーザー同士が card-legacy を共存できる", async () => {
    const app = buildApp();

    asUser(USER_A);
    const resA = await app.request(
      "/me/meishi-cards/card-legacy",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "A の名刺",
          document: sampleDoc("#ffffff"),
        }),
      },
      testBindings(),
    );
    expect(resA.status).toBe(201);

    asUser(USER_B);
    const resB = await app.request(
      "/me/meishi-cards/card-legacy",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "B の名刺",
          document: sampleDoc("#111827"),
        }),
      },
      testBindings(),
    );
    expect(resB.status).toBe(201);

    // USER_B が削除しても USER_A の card-legacy は消えない
    await app.request(
      "/me/meishi-cards/card-legacy",
      { method: "DELETE" },
      testBindings(),
    );

    asUser(USER_A);
    const listA = await app.request("/me/meishi-cards", {}, testBindings());
    const bodyA = await listA.json<{ cards: CardDto[] }>();
    expect(bodyA.cards).toHaveLength(1);
    expect(bodyA.cards[0]?.name).toBe("A の名刺");
  });

  it("baseRevision が一致しない更新・既存 ID への新規作成・削除済みへの更新は 409 と最新 card を返す", async () => {
    const app = buildApp();

    await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "v1", document: sampleDoc("#ffffff") }),
      },
      testBindings(),
    );
    await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "v2",
          document: sampleDoc("#ef4444"),
          baseRevision: 1,
        }),
      },
      testBindings(),
    );

    // 古い baseRevision=1 で保存 -> 409 + サーバ最新の v2
    const staleRes = await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "stale",
          document: sampleDoc("#3b82f6"),
          baseRevision: 1,
        }),
      },
      testBindings(),
    );
    expect(staleRes.status).toBe(409);
    const staleBody = await staleRes.json<{
      code: string;
      card: CardDto | null;
    }>();
    expect(staleBody.code).toBe("meishi_card_conflict");
    expect(staleBody.card?.revision).toBe(2);
    expect(staleBody.card?.name).toBe("v2");

    // 既存 ID へ baseRevision 無しで新規作成 -> 409 + サーバ最新の v2
    const dupCreateRes = await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "dup", document: sampleDoc("#3b82f6") }),
      },
      testBindings(),
    );
    expect(dupCreateRes.status).toBe(409);
    const dupCreateBody = await dupCreateRes.json<{
      code: string;
      card: CardDto | null;
    }>();
    expect(dupCreateBody.code).toBe("meishi_card_conflict");
    expect(dupCreateBody.card?.revision).toBe(2);

    // 削除済みの名刺を baseRevision 付きで更新 -> 409 + card: null
    await app.request(
      "/me/meishi-cards/card-1",
      { method: "DELETE" },
      testBindings(),
    );
    const deletedUpdateRes = await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "after delete",
          document: sampleDoc("#3b82f6"),
          baseRevision: 2,
        }),
      },
      testBindings(),
    );
    expect(deletedUpdateRes.status).toBe(409);
    const deletedUpdateBody = await deletedUpdateRes.json<{
      code: string;
      card: CardDto | null;
    }>();
    expect(deletedUpdateBody.code).toBe("meishi_card_conflict");
    expect(deletedUpdateBody.card).toBeNull();
  });

  it("1 人 20 枚の上限で 21 枚目の新規作成を弾き、既存名刺の更新は通す", async () => {
    const app = buildApp();

    for (let i = 1; i <= MEISHI_MAX_CARDS; i += 1) {
      const res = await app.request(
        `/me/meishi-cards/card-${i}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: `名刺 ${i}`, document: sampleDoc() }),
        },
        testBindings(),
      );
      expect(res.status).toBe(201);
    }

    const overRes = await app.request(
      "/me/meishi-cards/card-21",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "名刺 21", document: sampleDoc() }),
      },
      testBindings(),
    );
    expect(overRes.status).toBe(400);
    expect(await overRes.json<{ code: string }>()).toMatchObject({
      code: "meishi_card_limit",
    });

    // 既存名刺の更新は 20 枚のまま成功する
    const updateExisting = await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "名刺 1 更新",
          document: sampleDoc("#111827"),
          baseRevision: 1,
        }),
      },
      testBindings(),
    );
    expect(updateExisting.status).toBe(200);
  });

  it("不正な document と 32KB 超の document を弾く", async () => {
    const app = buildApp();

    const invalidRes = await app.request(
      "/me/meishi-cards/card-bad",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "bad",
          document: {
            version: 1,
            canvas: {
              aspectRatio: 1.6,
              background: { kind: "solid", color: "not-a-color" },
            },
            elements: [],
          },
        }),
      },
      testBindings(),
    );
    expect(invalidRes.status).toBe(400);
    expect(await invalidRes.json<{ code: string }>()).toMatchObject({
      code: "invalid_request",
    });

    const hugeElements = Array.from({ length: 40 }, (_, i) => ({
      id: `t-${i}`,
      type: "text" as const,
      transform: { x: 0.1, y: 0.1, width: 0.5, height: 0.1, rotation: 0 },
      text: "あ".repeat(350),
      source: "custom" as const,
      fontSize: 18,
      fontFamily: "system" as const,
      fontWeight: "normal" as const,
      fontStyle: "normal" as const,
      color: "#111827",
      align: "left" as const,
    }));
    const hugeRes = await app.request(
      "/me/meishi-cards/card-huge",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "huge",
          document: {
            version: 1,
            canvas: {
              aspectRatio: 1.6,
              background: { kind: "solid", color: "#ffffff" },
            },
            elements: hugeElements,
          },
        }),
      },
      testBindings(),
    );
    expect(hugeRes.status).toBe(400);
    expect(await hugeRes.json<{ code: string }>()).toMatchObject({
      code: "meishi_document_too_large",
    });
  });

  it("PUT /me/meishi-default と DELETE 時の既定繰り上げが動く", async () => {
    const app = buildApp();

    await app.request(
      "/me/meishi-cards/card-old",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "古い", document: sampleDoc() }),
      },
      testBindings(),
    );
    await db
      .update(meishiCards)
      .set({ createdAt: new Date(1_000_000) })
      .where(eq(meishiCards.id, "card-old"));

    await app.request(
      "/me/meishi-cards/card-new",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "新しい", document: sampleDoc() }),
      },
      testBindings(),
    );

    // 存在しない ID は 404
    const missingRes = await app.request(
      "/me/meishi-default",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: "nonexistent" }),
      },
      testBindings(),
    );
    expect(missingRes.status).toBe(404);
    expect(await missingRes.json<{ code: string }>()).toMatchObject({
      code: "meishi_card_not_found",
    });

    // card-new を既定にする
    const setRes = await app.request(
      "/me/meishi-default",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: "card-new" }),
      },
      testBindings(),
    );
    expect(setRes.status).toBe(200);
    expect(await setRes.json()).toEqual({ defaultCardId: "card-new" });

    // 既定の card-new を削除すると最古の card-old に繰り上がる
    const delRes = await app.request(
      "/me/meishi-cards/card-new",
      { method: "DELETE" },
      testBindings(),
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ defaultCardId: "card-old" });

    // 最後の 1 枚を削除すると null になる
    const delLastRes = await app.request(
      "/me/meishi-cards/card-old",
      { method: "DELETE" },
      testBindings(),
    );
    expect(delLastRes.status).toBe(200);
    expect(await delLastRes.json()).toEqual({ defaultCardId: null });
  });

  it("DELETE /me（アカウント削除）でそのユーザーの meishi_cards 行がすべて消える", async () => {
    const app = buildApp();

    asUser(USER_A);
    await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "A1", document: sampleDoc() }),
      },
      testBindings(),
    );
    await app.request(
      "/me/meishi-default",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: "card-1" }),
      },
      testBindings(),
    );

    asUser(USER_B);
    await app.request(
      "/me/meishi-cards/card-1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "B1", document: sampleDoc() }),
      },
      testBindings(),
    );

    asUser(USER_A);
    const delMeRes = await app.request(
      "/me",
      { method: "DELETE" },
      testBindings(),
    );
    expect(delMeRes.status).toBe(204);

    const remainingA = await db
      .select()
      .from(meishiCards)
      .where(eq(meishiCards.userId, USER_A));
    const remainingB = await db
      .select()
      .from(meishiCards)
      .where(eq(meishiCards.userId, USER_B));
    expect(remainingA).toHaveLength(0);
    expect(remainingB).toHaveLength(1);
  });
});
