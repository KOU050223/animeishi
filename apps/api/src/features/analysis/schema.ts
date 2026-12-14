import { createRoute, z } from "@hono/zod-openapi";
import {
  bearerAuth,
  bearerAuthWithAnnict,
  errorResponseSchema,
} from "@api/lib/openapi";
import { WATCH_STATES } from "@api/db/schema";

const analysisSectionSchema = z.object({
  key: z.string(),
  title: z.string(),
  insight: z.string(),
  facts: z.array(z.object({ label: z.string(), value: z.string() })),
  evidenceWorks: z.array(
    z.object({
      annictWorkId: z.number().int(),
      title: z.string(),
      state: z.enum(WATCH_STATES),
    }),
  ),
});

const analysisResultSchema = z.object({
  summary: z.string(),
  epithet: z.string().nullable().openapi({
    description:
      "視聴傾向を一言で表す短い称号（例「作画オタク」）。称号を出す前に保存した結果や、生成に失敗したときは null",
  }),
  recommendedGenres: z.array(z.string()),
  sections: z.array(analysisSectionSchema),
  generatedAt: z.string(),
  workCount: z.number().int(),
});

const analysisRateLimitedSchema = z.object({
  error: z.string(),
  code: z.enum(["generation_limit"]),
});
const recommendationRateLimitedSchema = z.object({
  error: z.string(),
  code: z.enum(["generation_limit", "annict_rate_limited"]),
});

const recommendationUnauthorizedSchema = z.object({
  error: z.string(),
  code: z.enum([
    "unauthorized",
    "annict_token_required",
    "annict_token_invalid",
  ]),
});

const recommendedWorkSchema = z.object({
  annictWorkId: z.number().int(),
  title: z.string(),
  titleKana: z.string().nullable(),
  titleEn: z.string().nullable(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().int().nullable(),
  hostedImageUrl: z.string().nullable(),
  reason: z.string(),
});

const recommendationResultSchema = z.object({
  works: z.array(recommendedWorkSchema),
  generatedAt: z.string(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

export const getAnalysisRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["analysis"],
  summary: "保存済みの視聴傾向分析を取得する",
  description:
    "直近の分析結果を返す。一度も実行していない（または生成中）の場合は null。",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ analysis: analysisResultSchema.nullable() }),
        },
      },
      description: "分析結果（未実行なら null）",
    },
    401: jsonError("未認証"),
  },
});

export const generateAnalysisRoute = createRoute({
  method: "post",
  path: "/",
  tags: ["analysis"],
  summary: "視聴履歴を Workers AI で分析する",
  description:
    "視聴履歴をサーバー側で集計して Workers AI に投げ、傾向テキスト・短い称号・" +
    "おすすめジャンルに加え、根拠データ付きのレポート項目（sections）を返す。" +
    "入力が変わらない間は 24h キャッシュを返し（cached=true）、生成実行は" +
    "ユーザーごとに 24h あたり 5 回まで（超過時は 429 + Retry-After）。",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            analysis: analysisResultSchema,
            cached: z.boolean(),
          }),
        },
      },
      description: "分析結果（cached=true ならキャッシュ由来）",
    },
    400: jsonError("視聴履歴が空"),
    401: jsonError("未認証"),
    429: {
      headers: z.object({ "Retry-After": z.string() }),
      content: { "application/json": { schema: analysisRateLimitedSchema } },
      description: "生成回数制限（Retry-After ヘッダ付き）",
    },
    502: jsonError("Workers AI の生成に失敗"),
  },
});

export const getRecommendationsRoute = createRoute({
  method: "get",
  path: "/recommendations",
  tags: ["analysis"],
  summary: "保存済みの AI おすすめ作品を取得する",
  description:
    "直近のおすすめ生成結果を返す。一度も実行していない（または生成中）の場合は null。" +
    "Annict トークンは不要（保存済みデータを返すだけ）。",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            recommendations: recommendationResultSchema.nullable(),
          }),
        },
      },
      description: "おすすめ結果（未実行なら null）",
    },
    401: jsonError("未認証"),
  },
});

export const generateRecommendationsRoute = createRoute({
  method: "post",
  path: "/recommendations",
  tags: ["analysis"],
  summary: "視聴履歴からおすすめ作品を生成する",
  description:
    "視聴履歴（＋保存済みの分析結果があればそれ）を入力に Workers AI で" +
    "おすすめ候補を生成し、Annict searchWorks で実在する作品に照合して、" +
    "本人の視聴履歴に無い作品だけを返す。入力が変わらない間は 24h キャッシュを" +
    "返し（cached=true）、生成実行はユーザーごとに 24h あたり 5 回まで" +
    "（超過時は 429 + Retry-After）。Annict 連携が必要（未連携は 401）。",
  security: bearerAuthWithAnnict,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            recommendations: recommendationResultSchema,
            cached: z.boolean(),
          }),
        },
      },
      description: "おすすめ結果（cached=true ならキャッシュ由来）",
    },
    400: jsonError("視聴履歴が空"),
    401: {
      content: {
        "application/json": { schema: recommendationUnauthorizedSchema },
      },
      description: "未認証 / Annict 連携が必要",
    },
    429: {
      headers: z.object({ "Retry-After": z.string() }),
      content: {
        "application/json": { schema: recommendationRateLimitedSchema },
      },
      description: "生成回数制限（Retry-After ヘッダ付き）",
    },
    502: jsonError("Workers AI または Annict との通信に失敗"),
  },
});
