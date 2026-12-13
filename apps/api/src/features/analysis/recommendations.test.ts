import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { analysis } from "@api/features/analysis";
import {
  buildAnalysisInput,
  computeInputHash,
} from "@api/features/analysis/service";
import { watchHistoryRepository } from "@api/features/watch-history/repository";
import { workRatingsRepository } from "@api/features/work-ratings/repository";
import {
  analyses,
  annictWorks,
  recommendations,
  users,
  watchHistory,
  workRatings,
} from "@api/db/schema";
import { RECOMMENDATION_MAX_GENERATIONS_PER_WINDOW } from "@api/features/analysis/recommendationRepository";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_testreco01";
const OTHER_USER_ID = "user_testreco02";
const ANNICT_TOKEN = "annict-token-for-test";

type TestEnv = {
  Bindings: {
    DB: D1Database;
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
    AI: Ai;
  };
  Variables: {
    clerkUserId: string;
  };
};

const aiRun = vi.fn();

const TEST_BINDINGS = {
  DB: env.DB,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
  AI: { run: aiRun } as unknown as Ai,
};

const AI_PAYLOAD = {
  recommendations: [
    { title: "おすすめ作品9001", reason: "SF 好きに合いそう" },
    { title: "おすすめ作品9002", reason: "泣ける話題作" },
  ],
};

function aiChatCompletion(payload: unknown) {
  return {
    id: "chatcmpl-test",
    object: "chat.completion",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content:
            typeof payload === "string" ? payload : JSON.stringify(payload),
        },
        finish_reason: "stop",
      },
    ],
  };
}

function searchWorksResponse(nodes: unknown[]): Response {
  return new Response(
    JSON.stringify({
      data: {
        searchWorks: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes,
        },
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function workNode(annictId: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `node-${annictId}`,
    annictId,
    malAnimeId: null,
    title: `おすすめ作品${annictId}`,
    titleKana: null,
    titleEn: null,
    seasonName: "2026-spring",
    seasonYear: 2026,
    image: { recommendedImageUrl: `https://img/${annictId}.jpg` },
    ...overrides,
  };
}

function stubAnnictFetch(nodes: unknown[]) {
  const fetchMock = vi
    .fn()
    .mockImplementation(() => Promise.resolve(searchWorksResponse(nodes)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/me/analysis", analysis);
  return app;
}

describe("AI おすすめ生成 API", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    aiRun.mockReset();

    const now = new Date();
    for (const [id, name] of [
      [USER_ID, "テストユーザー"],
      [OTHER_USER_ID, "別ユーザー"],
    ] as const) {
      await db.insert(users).values({
        id,
        username: name,
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function seedHistory(
    workIds: number[],
    state: "WATCHED" | "WATCHING" = "WATCHED",
    userId = USER_ID,
  ) {
    const now = new Date();
    for (const id of workIds) {
      await db
        .insert(annictWorks)
        .values({
          annictWorkId: id,
          title: `テスト作品${id}`,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
    await db.insert(watchHistory).values(
      workIds.map((id, i) => ({
        userId,
        annictWorkId: id,
        state,
        updatedAt: new Date(now.getTime() + i * 1000),
      })),
    );
  }

  function getRecommendations() {
    return buildApp().request(
      "/me/analysis/recommendations",
      { method: "GET" },
      TEST_BINDINGS,
    );
  }

  function postRecommendations(annictToken: string | null = ANNICT_TOKEN) {
    const headers: Record<string, string> = {};
    if (annictToken) headers["X-Annict-Token"] = annictToken;
    return buildApp().request(
      "/me/analysis/recommendations",
      { method: "POST", headers },
      TEST_BINDINGS,
    );
  }

  describe("認証なし", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue(
        null as unknown as ReturnType<typeof getAuth>,
      );
    });

    it("GET: 401 を返す", async () => {
      const res = await getRecommendations();
      expect(res.status).toBe(401);
    });

    it("POST: 401 を返す", async () => {
      const res = await postRecommendations();
      expect(res.status).toBe(401);
    });
  });

  describe("認証あり", () => {
    beforeEach(() => {
      vi.mocked(getAuth).mockReturnValue({
        userId: USER_ID,
      } as ReturnType<typeof getAuth>);
    });

    it("GET: 未実行なら recommendations=null", async () => {
      const res = await getRecommendations();
      expect(res.status).toBe(200);
      const body = await res.json<{ recommendations: unknown }>();
      expect(body.recommendations).toBeNull();
    });

    it("POST: 視聴履歴が空なら 400 で AI を呼ばない", async () => {
      const res = await postRecommendations();
      expect(res.status).toBe(400);
      expect(aiRun).not.toHaveBeenCalled();
    });

    it("POST: Annict 未連携（トークン無し）なら 401 で生成枠を消費しない", async () => {
      await seedHistory([101]);
      const res = await postRecommendations(null);
      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_required");
      expect(aiRun).not.toHaveBeenCalled();
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row).toBeUndefined();
    });

    it("POST: AI の候補を Annict に照合して履歴外の作品だけ返し保存する", async () => {
      await seedHistory([101, 9002]);
      stubAnnictFetch([workNode(9001), workNode(9002)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      const res = await postRecommendations();
      expect(res.status).toBe(200);
      const [, aiInputs] = aiRun.mock.calls[0] as unknown as [
        string,
        {
          max_tokens: number;
          response_format: {
            type: string;
            json_schema: {
              name: string;
              strict: boolean;
              schema: { properties: Record<string, unknown> };
            };
          };
          chat_template_kwargs: { enable_thinking: boolean };
        },
      ];
      expect(aiInputs.max_tokens).toBe(2048);
      expect(aiInputs.chat_template_kwargs.enable_thinking).toBe(false);
      expect(aiInputs.response_format).toMatchObject({
        type: "json_schema",
        json_schema: {
          name: "recommendations",
          strict: true,
          schema: {
            properties: expect.objectContaining({
              recommendations: expect.objectContaining({ type: "array" }),
            }),
          },
        },
      });
      const body = await res.json<{
        recommendations: {
          works: {
            annictWorkId: number;
            title: string;
            hostedImageUrl: string | null;
            reason: string;
          }[];
          generatedAt: string;
        };
        cached: boolean;
      }>();
      expect(body.cached).toBe(false);
      expect(body.recommendations.works.map((w) => w.annictWorkId)).toEqual([
        9001,
      ]);
      expect(body.recommendations.works[0]?.reason).toBe("SF 好きに合いそう");
      expect(body.recommendations.works[0]?.hostedImageUrl).toContain(
        "/images/works/9001",
      );

      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row?.generationCount).toBe(1);
      const savedWorks = JSON.parse(row?.worksJson ?? "[]") as {
        annictWorkId: number;
      }[];
      expect(savedWorks.map((w) => w.annictWorkId)).toEqual([9001]);

      const cachedWork = await db.query.annictWorks.findFirst({
        where: eq(annictWorks.annictWorkId, 9001),
      });
      expect(cachedWork?.nodeId).toBe("node-9001");
    });

    async function currentInputHash() {
      const history = await watchHistoryRepository(
        db,
        USER_ID,
      ).getMyWatchHistory();
      const ratings = await workRatingsRepository(db, USER_ID).listMyRatings();
      return computeInputHash(buildAnalysisInput(history, [], ratings));
    }

    function insertAnalysis(inputHash: string | null) {
      return db.insert(analyses).values({
        userId: USER_ID,
        summary: "SF 中心の視聴傾向",
        payloadJson: JSON.stringify({ v: 2, genres: ["SF"], sections: [] }),
        inputHash,
        generatedAt: new Date(),
        workCount: 1,
        windowStartedAt: new Date(),
        generationCount: 1,
      });
    }

    function lastUserPrompt() {
      const [, inputs] = aiRun.mock.calls.at(-1) as unknown as [
        string,
        { messages: { role: string; content: string }[] },
      ];
      return inputs.messages.find((m) => m.role === "user")?.content ?? "";
    }

    it("POST: 作品の評価をプロンプトに含める（issue #416）", async () => {
      await seedHistory([101]);
      const now = new Date();
      await db.insert(workRatings).values({
        userId: USER_ID,
        annictWorkId: 101,
        rating: "great",
        createdAt: now,
        updatedAt: now,
      });
      stubAnnictFetch([workNode(9001)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      const res = await postRecommendations();
      expect(res.status).toBe(200);
      const user = lastUserPrompt();
      expect(user).toContain('"rating": "最高"');
    });

    it("POST: 保存済みの分析結果があるとプロンプトに傾向を含める", async () => {
      await seedHistory([101]);
      stubAnnictFetch([]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));
      await insertAnalysis(await currentInputHash());

      const res = await postRecommendations();
      expect(res.status).toBe(200);
      const user = lastUserPrompt();
      expect(user).toContain("SF 中心の視聴傾向");
      expect(user).toContain("現在のシーズン");
      expect(user).not.toContain("/no_think");
    });

    it("POST: 古い入力から生成された分析はプロンプトに載せない", async () => {
      await seedHistory([101]);
      stubAnnictFetch([]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));
      await insertAnalysis("stale-input-hash");

      const res = await postRecommendations();
      expect(res.status).toBe(200);
      expect(lastUserPrompt()).not.toContain("SF 中心の視聴傾向");
    });

    it("POST: 後から分析が生成されるとキャッシュを無効化して再生成する", async () => {
      await seedHistory([101]);
      stubAnnictFetch([workNode(9001)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      await postRecommendations();
      await insertAnalysis(await currentInputHash());

      const res = await postRecommendations();
      const body = await res.json<{ cached: boolean }>();
      expect(body.cached).toBe(false);
      expect(aiRun).toHaveBeenCalledTimes(2);
      expect(lastUserPrompt()).toContain("SF 中心の視聴傾向");
    });

    it("POST: 同じ履歴なら 24h 以内はキャッシュを返し AI・Annict を呼ばない", async () => {
      await seedHistory([101]);
      const fetchMock = stubAnnictFetch([workNode(9001)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      await postRecommendations();
      const callsAfterFirst = fetchMock.mock.calls.length;
      const second = await postRecommendations(null);
      expect(second.status).toBe(200);
      const body = await second.json<{ cached: boolean }>();
      expect(body.cached).toBe(true);
      expect(aiRun).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
    });

    it("POST: 視聴履歴が変わるとキャッシュを無効化して再生成する", async () => {
      await seedHistory([101]);
      stubAnnictFetch([workNode(9001)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      await postRecommendations();
      await db
        .update(watchHistory)
        .set({ state: "WATCHING" })
        .where(eq(watchHistory.userId, USER_ID));

      const res = await postRecommendations();
      const body = await res.json<{ cached: boolean }>();
      expect(body.cached).toBe(false);
      expect(aiRun).toHaveBeenCalledTimes(2);
    });

    it("POST: 生成回数が上限に達すると 429 + Retry-After", async () => {
      await seedHistory([101]);
      await db.insert(recommendations).values({
        userId: USER_ID,
        windowStartedAt: new Date(),
        generationCount: RECOMMENDATION_MAX_GENERATIONS_PER_WINDOW,
      });

      const res = await postRecommendations();
      expect(res.status).toBe(429);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("generation_limit");
      const retryAfter = Number(res.headers.get("Retry-After"));
      expect(retryAfter).toBeGreaterThan(0);
      expect(aiRun).not.toHaveBeenCalled();
    });

    it("POST: 窓が切れていればカウンタがリセットされて生成できる", async () => {
      await seedHistory([101]);
      stubAnnictFetch([workNode(9001)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));
      await db.insert(recommendations).values({
        userId: USER_ID,
        windowStartedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        generationCount: RECOMMENDATION_MAX_GENERATIONS_PER_WINDOW,
      });

      const res = await postRecommendations();
      expect(res.status).toBe(200);
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row?.generationCount).toBe(1);
    });

    it("POST: AI が失敗したら 502 で結果は保存されず枠も消費しない", async () => {
      await seedHistory([101]);
      stubAnnictFetch([workNode(9001)]);
      aiRun.mockRejectedValue(new Error("workers ai is down"));

      const res = await postRecommendations();
      expect(res.status).toBe(502);
      const getRes = await getRecommendations();
      const body = await getRes.json<{ recommendations: unknown }>();
      expect(body.recommendations).toBeNull();
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row?.generationCount).toBe(0);
    });

    it("POST: 失敗で枠が戻るので直後の再生成が成功する", async () => {
      await seedHistory([101]);
      stubAnnictFetch([workNode(9001)]);
      aiRun
        .mockRejectedValueOnce(new Error("workers ai is down"))
        .mockResolvedValueOnce(aiChatCompletion(AI_PAYLOAD));

      expect((await postRecommendations()).status).toBe(502);
      expect((await postRecommendations()).status).toBe(200);

      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row?.generationCount).toBe(1);
      expect(row?.worksJson).not.toBeNull();
    });

    it("POST: 返却時に窓が切り替わっていたら新しい窓の回数を減らさない", async () => {
      await seedHistory([101]);
      let rejectAi!: (reason: unknown) => void;
      aiRun.mockImplementation(
        () =>
          new Promise((_, reject) => {
            rejectAi = reject;
          }),
      );

      const pending = postRecommendations();
      const findRow = () =>
        db.query.recommendations.findFirst({
          where: eq(recommendations.userId, USER_ID),
        });
      let claimedRow: Awaited<ReturnType<typeof findRow>>;
      for (let i = 0; i < 100 && !claimedRow?.inputHash; i++) {
        claimedRow = await findRow();
        await new Promise((r) => setTimeout(r, 10));
      }
      expect(claimedRow?.inputHash).not.toBeNull();

      const claimedWindowMs = claimedRow!.windowStartedAt.getTime();
      await db
        .update(recommendations)
        .set({
          windowStartedAt: new Date(claimedWindowMs + 60_000),
          generationCount: 2,
          inputHash: "newer-claim",
        })
        .where(eq(recommendations.userId, USER_ID));

      rejectAi(new Error("workers ai is down"));
      expect((await pending).status).toBe(502);

      const row = await findRow();
      expect(row?.generationCount).toBe(2);
    });

    it("POST: Annict の照合が 401 なら annict_token_invalid を返し枠も消費しない", async () => {
      await seedHistory([101]);
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("", { status: 401 })),
      );
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      const res = await postRecommendations();
      expect(res.status).toBe(401);
      const body = await res.json<{ code: string }>();
      expect(body.code).toBe("annict_token_invalid");
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row?.generationCount).toBe(0);
    });

    it("POST: Annict の照合が 500 なら上流障害として 502 を返し枠も消費しない", async () => {
      await seedHistory([101]);
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("", { status: 500 })),
      );
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));

      const res = await postRecommendations();
      expect(res.status).toBe(502);
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, USER_ID),
      });
      expect(row?.generationCount).toBe(0);
    });

    it("GET: 他ユーザーの結果は返らない", async () => {
      await seedHistory([101]);
      stubAnnictFetch([workNode(9001)]);
      aiRun.mockResolvedValue(aiChatCompletion(AI_PAYLOAD));
      await postRecommendations();

      vi.mocked(getAuth).mockReturnValue({
        userId: OTHER_USER_ID,
      } as ReturnType<typeof getAuth>);
      const res = await getRecommendations();
      const body = await res.json<{ recommendations: unknown }>();
      expect(body.recommendations).toBeNull();
    });
  });
});

describe("matchCandidateWorks", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function candidateWorkNode(
    annictId: number,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      id: `node-${annictId}`,
      annictId,
      malAnimeId: null,
      title: `作品${annictId}`,
      titleKana: null,
      titleEn: null,
      seasonName: "2026-spring",
      seasonYear: 2026,
      image: { recommendedImageUrl: null },
      ...overrides,
    };
  }

  it("union 検索の結果から各候補の最一致作品を選び履歴外だけ残す", async () => {
    const { matchCandidateWorks } =
      await import("@api/features/analysis/recommendationService");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            searchWorks: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                candidateWorkNode(1, { title: "進撃の巨人" }),
                candidateWorkNode(2, { title: "呪術廻戦" }),
                candidateWorkNode(3, { title: "無関係な作品" }),
              ],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const matched = await matchCandidateWorks(
      "tok",
      [
        { title: "進撃の巨人", reason: "A" },
        { title: "呪術廻戦", reason: "B" },
        { title: "無関係な作品", reason: "C" },
      ],
      new Set([3]),
    );

    expect(matched.map((m) => m.work.annictWorkId)).toEqual([1, 2]);
    expect(matched.map((m) => m.reason)).toEqual(["A", "B"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("union で拾えなかった候補は単発検索で救い、別作品への誤照合はしない", async () => {
    const { matchCandidateWorks } =
      await import("@api/features/analysis/recommendationService");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              searchWorks: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [],
              },
            },
          }),
          { status: 200 },
        ),
      )
      .mockImplementation((_url, init) => {
        const body = JSON.parse((init as RequestInit).body as string) as {
          variables: { titles: string[] };
        };
        const title = body.variables.titles[0] ?? "";
        const nodes =
          title === "存在しない作品"
            ? [candidateWorkNode(99, { title: "全然違う作品" })]
            : [candidateWorkNode(7, { title })];
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                searchWorks: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes,
                },
              },
            }),
            { status: 200 },
          ),
        );
      });
    vi.stubGlobal("fetch", fetchMock);

    const matched = await matchCandidateWorks(
      "tok",
      [
        { title: "ぼっち・ざ・ろっく！", reason: "A" },
        { title: "存在しない作品", reason: "B" },
      ],
      new Set(),
    );

    expect(matched.map((m) => m.work.annictWorkId)).toEqual([7]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("union で部分一致しか取れなかった候補は単発検索で正式タイトルを照合し直す", async () => {
    const { matchCandidateWorks } =
      await import("@api/features/analysis/recommendationService");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              searchWorks: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [candidateWorkNode(1, { title: "名探偵コナン" })],
              },
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              searchWorks: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  candidateWorkNode(2, {
                    title: "劇場版 名探偵コナン 黒鉄の魚影",
                  }),
                ],
              },
            },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const matched = await matchCandidateWorks(
      "tok",
      [{ title: "劇場版 名探偵コナン 黒鉄の魚影", reason: "A" }],
      new Set(),
    );

    expect(matched.map((m) => m.work.annictWorkId)).toEqual([2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("複数候補が同じ作品に寄ったときは先に出た候補だけ残す", async () => {
    const { matchCandidateWorks } =
      await import("@api/features/analysis/recommendationService");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                searchWorks: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [candidateWorkNode(1, { title: "鬼滅の刃" })],
                },
              },
            }),
            { status: 200 },
          ),
        ),
      ),
    );

    const matched = await matchCandidateWorks(
      "tok",
      [
        { title: "鬼滅の刃", reason: "A" },
        { title: "鬼滅の刃 無限列車編", reason: "B" },
      ],
      new Set(),
    );

    expect(matched.map((m) => m.reason)).toEqual(["A"]);
  });
});
