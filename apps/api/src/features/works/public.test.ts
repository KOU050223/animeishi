import { describe, it, expect, beforeEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { isKitsuMappingsUrl, makeKitsuResponse } from "@api/test-utils/kitsu";
import { seasonWorksCacheUrl } from "@api/lib/catalog/seasonWorksCache";
import { publicWorks } from "./public";
import { publicSeasonPageCacheUrl } from "./service";

const SHARED_TOKEN = "tok_shared_public";
const SEASONS = ["2025-spring", "2031-winter", "2031"];

function buildApp() {
  const app = applyApiErrorHandling(new Hono());
  app.route("/public/works", publicWorks);
  return app;
}

/** hasMore のときは呼ぶたびに新しいカーソルを返し、続きのページがある状態にする */
function mockAnnictSeason(annictIds: number[], hasMore = false) {
  let calls = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (isKitsuMappingsUrl(url)) return makeKitsuResponse({});
    calls += 1;
    const pageInfo = hasMore
      ? { hasNextPage: true, endCursor: `annict-cursor-${calls}` }
      : { hasNextPage: false, endCursor: null };
    return new Response(
      JSON.stringify({
        data: {
          searchWorks: {
            pageInfo,
            nodes: annictIds.map((annictId) => ({
              id: `node-${annictId}`,
              annictId,
              title: `作品${annictId}`,
              titleKana: null,
              titleEn: null,
              seasonName: "2025-spring",
              seasonYear: 2025,
              malAnimeId: null,
              image: null,
            })),
          },
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
}

function requestBody(fetchMock: ReturnType<typeof mockAnnictSeason>) {
  const [, init] = fetchMock.mock.calls[0]!;
  return {
    auth: new Headers((init as RequestInit).headers).get("Authorization"),
    body: JSON.parse((init as RequestInit).body as string),
  };
}

async function get(path: string, bindings: Record<string, unknown>) {
  return buildApp().request(path, {}, { DB: env.DB, ...bindings });
}

describe("GET /public/works/season", () => {
  beforeEach(async () => {
    await setupTestDb(env.DB);
    vi.restoreAllMocks();
    for (const season of SEASONS) {
      await caches.default.delete(seasonWorksCacheUrl(season));
      for (const after of [null, "cursor-1"]) {
        await caches.default.delete(publicSeasonPageCacheUrl(season, after));
      }
    }
  });

  it("ログインなしで、共用トークンを使って指定シーズンの作品一覧を返す", async () => {
    const fetchMock = mockAnnictSeason([11, 12]);
    const res = await get("/public/works/season?season=2025-spring", {
      ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN,
    });

    expect(res.status).toBe(200);
    const json = await res.json<{
      works: { annictWorkId: number; hostedImageUrl: string | null }[];
      hasNextPage: boolean;
    }>();
    expect(json.works.map((w) => w.annictWorkId)).toEqual([11, 12]);
    expect(json.hasNextPage).toBe(false);
    const { auth, body } = requestBody(fetchMock);
    expect(auth).toBe(`Bearer ${SHARED_TOKEN}`);
    expect(body.variables.seasons).toEqual(["2025-spring"]);
  });

  it("年だけを指定するとその年の 4 クールを検索する", async () => {
    const fetchMock = mockAnnictSeason([]);
    const res = await get("/public/works/season?season=2031", {
      ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN,
    });

    expect(res.status).toBe(200);
    expect(requestBody(fetchMock).body.variables.seasons).toHaveLength(4);
  });

  it("全件を 1 ページで取れたシーズンはキャッシュから返し、Annict を呼ばない", async () => {
    const first = mockAnnictSeason([21]);
    await get("/public/works/season?season=2031-winter", {
      ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN,
    });
    expect(first).toHaveBeenCalled();
    vi.restoreAllMocks();

    const second = mockAnnictSeason([99]);
    const res = await get("/public/works/season?season=2031-winter", {
      ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN,
    });
    const json = await res.json<{ works: { annictWorkId: number }[] }>();
    expect(json.works.map((w) => w.annictWorkId)).toEqual([21]);
    expect(
      second.mock.calls.some(([input]) =>
        String(input instanceof Request ? input.url : input).includes("annict"),
      ),
    ).toBe(false);
  });

  it("season が無い・形式が違うときは 400 を返し、キーワード検索は受け付けない", async () => {
    const fetchMock = mockAnnictSeason([]);
    for (const path of [
      "/public/works/season",
      "/public/works/season?season=spring",
      "/public/works/season?season=2025-fall",
      "/public/works/season?title=進撃",
      "/public/works/season?season=2025-spring&title=進撃",
    ]) {
      const res = await get(path, { ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN });
      expect(res.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("続きのページも含め、全件が 1 ページに収まらないシーズンもページごとにキャッシュする", async () => {
    for (const path of [
      "/public/works/season?season=2025-spring",
      "/public/works/season?season=2025-spring&after=cursor-1",
    ]) {
      vi.restoreAllMocks();
      const first = mockAnnictSeason([31], true);
      const firstRes = await get(path, {
        ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN,
      });
      expect(firstRes.status).toBe(200);
      const firstJson = await firstRes.json<{ hasNextPage: boolean }>();
      expect(firstJson.hasNextPage).toBe(true);
      expect(first).toHaveBeenCalled();

      vi.restoreAllMocks();
      const second = mockAnnictSeason([99], true);
      const res = await get(path, { ANNICT_SHARED_READ_TOKEN: SHARED_TOKEN });
      expect(await res.json()).toEqual(firstJson);
      expect(
        second.mock.calls.some(([input]) =>
          String(input instanceof Request ? input.url : input).includes(
            "annict",
          ),
        ),
      ).toBe(false);
    }
  });

  it("共用トークンが未設定なら 503 を返す", async () => {
    const res = await get("/public/works/season?season=2025-spring", {});

    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      code: "annict_shared_token_unavailable",
    });
  });
});
