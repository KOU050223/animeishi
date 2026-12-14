import { ANNICT_STATUS_STATES } from "@api/lib/annict/statusState";
import { createRoute, z } from "@hono/zod-openapi";
import { WORKS_LOOKUP_MAX_IDS } from "@animeishi/shared";
import { requireAnnictWorkCatalog } from "@api/lib/annict/middleware";
import { requireAuth } from "@api/middleware/auth";
import {
  annictRateLimitedResponse,
  annictSharedTokenUnavailableResponse,
  annictUpstreamErrorResponse,
  bearerAuth,
  bearerAuthWithAnnict,
  errorResponseSchema,
} from "@api/lib/openapi";

const seasonParamSchema = z
  .string()
  .trim()
  .regex(/^\d{4}(-(winter|spring|summer|autumn))?$/, "Invalid season format");

const worksSearchQuerySchema = z.object({
  title: z.string().trim().optional(),
  season: seasonParamSchema.optional(),
  after: z.string().trim().min(1).optional(),
});

export const annictWorkIdParamSchema = z.object({
  annictWorkId: z.coerce.number().int().positive(),
});

const worksLookupQuerySchema = z.object({
  ids: z
    .string()
    .min(1)
    .openapi({
      description: `カンマ区切りの annictWorkId（最大 ${WORKS_LOOKUP_MAX_IDS} 件）`,
      example: "1,2,3",
    })
    .transform((raw) => raw.split(",").map(Number))
    .pipe(
      z
        .array(z.number().int().positive())
        .min(1)
        .max(WORKS_LOOKUP_MAX_IDS, `Up to ${WORKS_LOOKUP_MAX_IDS} ids`),
    ),
});

const worksCandidatesQuerySchema = z.object({
  title: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const catalogDescription =
  "本人の Annict トークンが無ければ運営者の共用トークンで読む。どちらも無ければ 401（code: annict_token_required）。";

const annictWorkEntrySchema = z.object({
  annictWorkId: z.number(),
  nodeId: z.string(),
  state: z.enum(ANNICT_STATUS_STATES).nullable(),
  title: z.string(),
  titleKana: z.string().nullable(),
  titleEn: z.string().nullable(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().nullable(),
  imageUrl: z.string().nullable(),
  malAnimeId: z.number().nullable(),
  media: z.string().nullable().optional(),
  watchersCount: z.number().nullable().optional(),
});

const resolvedImageFields = {
  resolvedImageUrl: z.string().nullable(),
  hostedImageUrl: z.string().nullable(),
  genres: z.array(z.string()).nullable(),
};

const searchWorkSchema = annictWorkEntrySchema.extend(resolvedImageFields);

const cachedWorkSchema = searchWorkSchema.extend({
  nodeId: z.string().nullable(),
});

const workDetailSchema = searchWorkSchema.extend({
  titleRo: z.string().nullable(),
  media: z.string(),
  episodesCount: z.number(),
  noEpisodes: z.boolean(),
  watchersCount: z.number(),
  reviewsCount: z.number(),
  satisfactionRate: z.number().nullable(),
  officialSiteUrl: z.string().nullable(),
  officialSiteUrlEn: z.string().nullable(),
  wikipediaUrl: z.string().nullable(),
  wikipediaUrlEn: z.string().nullable(),
  twitterUsername: z.string().nullable(),
  twitterHashtag: z.string().nullable(),
  staffs: z.array(
    z.object({
      annictStaffId: z.number(),
      name: z.string(),
      role: z.string(),
      resource: z.object({
        kind: z.enum(["person", "organization"]),
        annictId: z.number(),
      }),
    }),
  ),
  casts: z.array(
    z.object({
      annictCastId: z.number(),
      annictPersonId: z.number(),
      personName: z.string(),
      characterName: z.string().nullable(),
      sortNumber: z.number(),
    }),
  ),
});

const annictWorkIdPath = {
  params: annictWorkIdParamSchema.extend({
    annictWorkId: annictWorkIdParamSchema.shape.annictWorkId.openapi({
      param: { name: "annictWorkId", in: "path" },
      example: 12345,
    }),
  }),
};

export const catalogStatusRoute = createRoute({
  method: "get",
  path: "/catalog-status",
  tags: ["works"],
  summary: "運営者の共用トークンで作品を閲覧できるかを返す",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ sharedCatalogAvailable: z.boolean() }),
        },
      },
      description: "共用トークンの有無",
    },
    401: jsonError("未認証"),
  },
});

export const searchWorksRoute = createRoute({
  method: "get",
  path: "/search",
  tags: ["works"],
  summary: "作品を検索する（title 指定で人気順、無指定でシーズン一覧）",
  description: catalogDescription,
  security: bearerAuthWithAnnict,
  middleware: [requireAuth, requireAnnictWorkCatalog] as const,
  request: { query: worksSearchQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            works: z.array(searchWorkSchema),
            hasNextPage: z.boolean(),
            endCursor: z.string().nullable(),
          }),
        },
      },
      description: "検索結果の 1 ページ",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証・Annict トークンが無い"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
    503: annictSharedTokenUnavailableResponse,
  },
});

export const lookupWorksRoute = createRoute({
  method: "get",
  path: "/lookup",
  tags: ["works"],
  summary: "annictWorkId の一覧から作品メタを引く（D1 キャッシュ優先）",
  description: catalogDescription,
  security: bearerAuthWithAnnict,
  middleware: [requireAuth, requireAnnictWorkCatalog] as const,
  request: { query: worksLookupQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ works: z.array(cachedWorkSchema) }),
        },
      },
      description: "見つかった作品（ids の順。見つからない ID は含めない）",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証・Annict トークンが無い"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
    503: annictSharedTokenUnavailableResponse,
  },
});

export const workCandidatesRoute = createRoute({
  method: "get",
  path: "/candidates",
  tags: ["works"],
  summary: "D1 キャッシュ済みの作品から候補を引く（Annict トークン不要）",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: { query: worksCandidatesQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            works: z.array(cachedWorkSchema.extend({ state: z.null() })),
          }),
        },
      },
      description: "候補（人気順）",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const workDetailRoute = createRoute({
  method: "get",
  path: "/{annictWorkId}",
  tags: ["works"],
  summary: "作品の詳細を取得する",
  description: catalogDescription,
  security: bearerAuthWithAnnict,
  middleware: [requireAuth, requireAnnictWorkCatalog] as const,
  request: annictWorkIdPath,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ work: workDetailSchema }),
        },
      },
      description: "作品の詳細",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証・Annict トークンが無い"),
    404: jsonError("作品が見つからない"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
    503: annictSharedTokenUnavailableResponse,
  },
});

export const workCharactersRoute = createRoute({
  method: "get",
  path: "/{annictWorkId}/characters",
  tags: ["works"],
  summary: "作品のキャラクター一覧を取得する",
  description: catalogDescription,
  security: bearerAuthWithAnnict,
  middleware: [requireAuth, requireAnnictWorkCatalog] as const,
  request: annictWorkIdPath,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            work: annictWorkEntrySchema,
            characters: z.array(
              z.object({
                annictCharacterId: z.number(),
                name: z.string(),
                nameKana: z.string().nullable(),
                nameEn: z.string().nullable(),
                sortNumber: z.number(),
                imageUrl: z.string().nullable(),
              }),
            ),
          }),
        },
      },
      description: "キャラクター（キャスト順）",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証・Annict トークンが無い"),
    404: jsonError("作品が見つからない"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
    503: annictSharedTokenUnavailableResponse,
  },
});

// 未定義のクエリ（title 等）を黙って捨てると、キーワード検索が通ったように見えるので拒む
const publicSeasonWorksQuerySchema = z.strictObject({
  season: seasonParamSchema.openapi({
    description: "YYYY（通年）か YYYY-(winter|spring|summer|autumn)",
    example: "2025-spring",
  }),
  after: z.string().trim().min(1).optional(),
});

export const publicSeasonWorksRoute = createRoute({
  method: "get",
  path: "/season",
  tags: ["works"],
  summary: "シーズン・年別の作品一覧（未ログインで閲覧できる公開版）",
  description:
    "Annict の共用トークンで取得する。任意キーワードの検索は受け付けない（issue #990）",
  request: { query: publicSeasonWorksQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            works: z.array(searchWorkSchema),
            hasNextPage: z.boolean(),
            endCursor: z.string().nullable(),
          }),
        },
      },
      description: "シーズンの作品一覧の 1 ページ",
    },
    400: jsonError("入力エラー"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
    503: annictSharedTokenUnavailableResponse,
  },
});
