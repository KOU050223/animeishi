import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import {
  annictWorkCastCredits,
  annictWorkStaffCredits,
  annictWorks,
} from "@api/db/schema";
import { credits } from "@api/features/credits";
import { CREDIT_WORKS_PAGE_LIMIT } from "./schema";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const TEST_BINDINGS = {
  DB: env.DB,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono());
  app.route("/credits", credits);
  return app;
}

type CreditWorksBody = {
  name: string | null;
  items: {
    annictWorkId: number;
    title: string;
    roles: string[];
    characters: string[];
  }[];
  nextCursor: string | null;
};

async function get(path: string) {
  const res = await buildApp().request(path, { method: "GET" }, TEST_BINDINGS);
  return { status: res.status, body: await res.json<CreditWorksBody>() };
}

describe("GET /credits/{people,organizations}/:annictId/works", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReturnValue({
      userId: "user_credits1",
    } as unknown as ReturnType<typeof getAuth>);
    const now = new Date();
    await db.insert(annictWorks).values([
      {
        annictWorkId: 1,
        title: "古い作品",
        seasonName: "2010-autumn",
        seasonYear: 2010,
        updatedAt: now,
      },
      {
        annictWorkId: 2,
        title: "春の作品",
        seasonName: "2024-spring",
        seasonYear: 2024,
        updatedAt: now,
      },
      {
        annictWorkId: 3,
        title: "秋の作品",
        seasonName: "2024-autumn",
        seasonYear: 2024,
        updatedAt: now,
      },
      { annictWorkId: 4, title: "年不明の作品", updatedAt: now },
    ]);
    await db.insert(annictWorkStaffCredits).values([
      {
        annictWorkId: 1,
        annictStaffId: 101,
        resourceKind: "person",
        resourceAnnictId: 11,
        name: "人物A",
        roleText: "監督",
        sortNumber: 0,
      },
      {
        annictWorkId: 3,
        annictStaffId: 102,
        resourceKind: "person",
        resourceAnnictId: 11,
        name: "人物A",
        roleText: "絵コンテ",
        sortNumber: 1,
      },
      {
        annictWorkId: 3,
        annictStaffId: 103,
        resourceKind: "person",
        resourceAnnictId: 11,
        name: "人物A",
        roleText: "演出",
        sortNumber: 2,
      },
      {
        annictWorkId: 2,
        annictStaffId: 104,
        resourceKind: "organization",
        resourceAnnictId: 11,
        name: "スタジオ",
        roleText: "アニメーション制作",
        sortNumber: 0,
      },
    ]);
    await db.insert(annictWorkCastCredits).values([
      {
        annictWorkId: 4,
        annictCastId: 201,
        personAnnictId: 11,
        personName: "人物A",
        characterName: "主人公",
        sortNumber: 0,
      },
      {
        annictWorkId: 3,
        annictCastId: 202,
        personAnnictId: 11,
        personName: "人物A",
        characterName: "脇役",
        sortNumber: 3,
      },
    ]);
  });

  it("人物はスタッフ・キャストの作品を放送の新しい順に、役職とキャラクター名付きで返す", async () => {
    const { status, body } = await get("/credits/people/11/works");

    expect(status).toBe(200);
    expect(body.name).toBe("人物A");
    expect(body.items.map((i) => [i.title, i.roles, i.characters])).toEqual([
      ["秋の作品", ["絵コンテ", "演出"], ["脇役"]],
      ["古い作品", ["監督"], []],
      ["年不明の作品", [], ["主人公"]],
    ]);
    expect(body.nextCursor).toBeNull();
  });

  it("団体は同じ ID の人物と混ざらない", async () => {
    const { body } = await get("/credits/organizations/11/works");

    expect(body.name).toBe("スタジオ");
    expect(body.items.map((i) => [i.title, i.roles])).toEqual([
      ["春の作品", ["アニメーション制作"]],
    ]);
  });

  it("まだ取り込んでいない人物は空の一覧と name: null を返す", async () => {
    const { status, body } = await get("/credits/people/999/works");

    expect(status).toBe(200);
    expect(body).toEqual({ name: null, items: [], nextCursor: null });
  });

  it("件数が多いときは nextCursor で続きを取れる", async () => {
    const now = new Date();
    const extra = Array.from({ length: CREDIT_WORKS_PAGE_LIMIT }, (_, i) => ({
      annictWorkId: 1000 + i,
      title: `作品${i}`,
      seasonYear: 2000,
      updatedAt: now,
    }));
    for (const work of extra) {
      await db.insert(annictWorks).values(work);
      await db.insert(annictWorkStaffCredits).values({
        annictWorkId: work.annictWorkId,
        annictStaffId: work.annictWorkId,
        resourceKind: "organization",
        resourceAnnictId: 11,
        name: "スタジオ",
        roleText: "制作",
        sortNumber: 0,
      });
    }

    const first = await get("/credits/organizations/11/works");
    expect(first.body.items).toHaveLength(CREDIT_WORKS_PAGE_LIMIT);
    expect(first.body.nextCursor).toBe(String(CREDIT_WORKS_PAGE_LIMIT));

    const second = await get(
      `/credits/organizations/11/works?cursor=${first.body.nextCursor}`,
    );
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
  });

  it("未認証は 401", async () => {
    vi.mocked(getAuth).mockReturnValue(
      null as unknown as ReturnType<typeof getAuth>,
    );
    const { status } = await get("/credits/people/11/works");
    expect(status).toBe(401);
  });
});
