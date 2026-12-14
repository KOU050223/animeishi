import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { seasonBestsRoute } from "@api/features/season-bests";
import { share } from "@api/features/share";
import { annictWorks, users, watchHistory, workRatings } from "@api/db/schema";
import type { WorkRatingValue } from "@api/db/schema";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_seasonbest01";
const SEASON = "2026-autumn";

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
  app.route("/me/season-bests", seasonBestsRoute);
  app.route("/share", share);
  return app;
}

type GetBody = {
  works: { annictWorkId: number; rating: string | null }[];
  suggestedAnnictWorkIds: number[];
  saved: { annictWorkIds: number[]; shareToken: string } | null;
};

describe("今期のマイベスト API", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  async function seedWork(opts: {
    id: number;
    seasonName: string;
    state: "WATCHING" | "WATCHED" | "WANNA_WATCH";
    rating?: WorkRatingValue;
    updatedAt: number;
  }) {
    const at = new Date(opts.updatedAt * 1000);
    await db.insert(annictWorks).values({
      annictWorkId: opts.id,
      title: `作品${opts.id}`,
      seasonName: opts.seasonName,
      updatedAt: at,
    });
    await db.insert(watchHistory).values({
      userId: USER_ID,
      annictWorkId: opts.id,
      state: opts.state,
      updatedAt: at,
    });
    if (opts.rating) {
      await db.insert(workRatings).values({
        userId: USER_ID,
        annictWorkId: opts.id,
        rating: opts.rating,
        createdAt: at,
        updatedAt: at,
      });
    }
  }

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
    } as ReturnType<typeof getAuth>);
    const now = new Date();
    await db.insert(users).values({
      id: USER_ID,
      username: "ベスト選者",
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  it("GET: そのクールの視聴済み・視聴中を評価順に並べ、great・good の上位 3 本を候補にする", async () => {
    await seedWork({
      id: 1,
      seasonName: SEASON,
      state: "WATCHED",
      updatedAt: 10,
    });
    await seedWork({
      id: 2,
      seasonName: SEASON,
      state: "WATCHED",
      rating: "good",
      updatedAt: 20,
    });
    await seedWork({
      id: 3,
      seasonName: "2026-fall",
      state: "WATCHING",
      rating: "great",
      updatedAt: 5,
    });
    await seedWork({
      id: 4,
      seasonName: SEASON,
      state: "WATCHED",
      rating: "bad",
      updatedAt: 30,
    });
    await seedWork({
      id: 5,
      seasonName: SEASON,
      state: "WATCHED",
      rating: "good",
      updatedAt: 25,
    });
    await seedWork({
      id: 6,
      seasonName: SEASON,
      state: "WATCHED",
      rating: "good",
      updatedAt: 1,
    });
    await seedWork({
      id: 7,
      seasonName: SEASON,
      state: "WANNA_WATCH",
      rating: "great",
      updatedAt: 40,
    });
    await seedWork({
      id: 8,
      seasonName: "2026-summer",
      state: "WATCHED",
      rating: "great",
      updatedAt: 40,
    });

    const res = await buildApp().request(
      `/me/season-bests/${SEASON}`,
      {},
      TEST_BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = await res.json<GetBody>();
    expect(body.works.map((w) => w.annictWorkId)).toEqual([3, 5, 2, 6, 1, 4]);
    expect(body.suggestedAnnictWorkIds).toEqual([3, 5, 2]);
    expect(body.saved).toBeNull();
  });

  it("GET: 形式の違うクールは 400", async () => {
    const res = await buildApp().request(
      "/me/season-bests/2026-fall",
      {},
      TEST_BINDINGS,
    );
    expect(res.status).toBe(400);
  });

  it("PUT: 保存し直しても共有トークンは変わらず、選択だけが置き換わる", async () => {
    await seedWork({
      id: 1,
      seasonName: SEASON,
      state: "WATCHED",
      updatedAt: 10,
    });
    await seedWork({
      id: 2,
      seasonName: SEASON,
      state: "WATCHING",
      updatedAt: 20,
    });
    const app = buildApp();
    const put = (ids: number[]) =>
      app.request(
        `/me/season-bests/${SEASON}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ annictWorkIds: ids }),
        },
        TEST_BINDINGS,
      );

    const first = await (await put([1, 2])).json<{ shareToken: string }>();
    const second = await (await put([2])).json<{ shareToken: string }>();
    expect(second.shareToken).toBe(first.shareToken);

    const res = await app.request(
      `/me/season-bests/${SEASON}`,
      {},
      TEST_BINDINGS,
    );
    const body = await res.json<GetBody>();
    expect(body.saved).toEqual({
      annictWorkIds: [2],
      shareToken: first.shareToken,
    });
  });

  it("PUT: そのクールに視聴していない作品は選べない", async () => {
    await seedWork({
      id: 1,
      seasonName: SEASON,
      state: "WANNA_WATCH",
      updatedAt: 10,
    });
    await seedWork({
      id: 2,
      seasonName: "2026-summer",
      state: "WATCHED",
      updatedAt: 10,
    });
    const app = buildApp();
    for (const id of [1, 2]) {
      const res = await app.request(
        `/me/season-bests/${SEASON}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ annictWorkIds: [id] }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
    }
  });

  it("PUT: 4 本以上や重複は 400", async () => {
    const app = buildApp();
    for (const ids of [[1, 2, 3, 4], [1, 1], []]) {
      const res = await app.request(
        `/me/season-bests/${SEASON}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ annictWorkIds: ids }),
        },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(400);
    }
  });

  it("共有ページ: 順位順に作品を並べ、ハッシュタグと 1 位のポスターを OGP に出す", async () => {
    await seedWork({
      id: 1,
      seasonName: SEASON,
      state: "WATCHED",
      updatedAt: 10,
    });
    await seedWork({
      id: 2,
      seasonName: SEASON,
      state: "WATCHED",
      updatedAt: 20,
    });
    const app = buildApp();
    const putRes = await app.request(
      `/me/season-bests/${SEASON}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annictWorkIds: [2, 1] }),
      },
      TEST_BINDINGS,
    );
    const { shareToken } = await putRes.json<{ shareToken: string }>();

    const res = await app.request(
      `http://localhost/share/season-bests/${shareToken}`,
      { headers: { Accept: "text/html" } },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("2026年秋アニメ マイベスト");
    expect(page).toContain("#アニ名刺今期ベスト");
    expect(page.indexOf("作品2")).toBeLessThan(page.indexOf("作品1"));
    expect(page).toContain(
      '<meta property="og:image" content="http://localhost/images/works/2"',
    );
  });

  it("共有ページ: Accept が */* のクローラーにも HTML を返し、JSON は明示したときだけ返す", async () => {
    await seedWork({
      id: 1,
      seasonName: SEASON,
      state: "WATCHED",
      updatedAt: 10,
    });
    const app = buildApp();
    const putRes = await app.request(
      `/me/season-bests/${SEASON}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annictWorkIds: [1] }),
      },
      TEST_BINDINGS,
    );
    const { shareToken } = await putRes.json<{ shareToken: string }>();

    const crawler = await app.request(
      `/share/season-bests/${shareToken}`,
      { headers: { Accept: "*/*" } },
      TEST_BINDINGS,
    );
    expect(crawler.headers.get("content-type")).toContain("text/html");

    const json = await app.request(
      `/share/season-bests/${shareToken}`,
      { headers: { Accept: "application/json" } },
      TEST_BINDINGS,
    );
    expect(await json.json()).toMatchObject({
      season: SEASON,
      owner: { username: "ベスト選者" },
      items: [{ annictWorkId: 1, title: "作品1" }],
    });
  });

  it("共有ページ: 知らないトークンは 404", async () => {
    const res = await buildApp().request(
      "/share/season-bests/unknown-token",
      { headers: { Accept: "text/html" } },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(404);
  });
});
