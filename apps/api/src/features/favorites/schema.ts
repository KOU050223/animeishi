import { createRoute, z } from "@hono/zod-openapi";
import {
  annictRateLimitedResponse,
  annictSharedTokenUnavailableResponse,
  annictUpstreamErrorResponse,
  bearerAuth,
  bearerAuthWithAnnict,
  errorResponseSchema,
  successResponseSchema,
} from "@api/lib/openapi";

const favoriteSchema = z.object({
  id: z.number().int(),
  userId: z.string(),
  annictWorkId: z.number().int(),
  createdAt: z.string(),
});

const favoriteItemSchema = z.object({
  id: z.number().int(),
  userId: z.string(),
  annictWorkId: z.number().int(),
  createdAt: z.string(),
  title: z.string(),
  titleKana: z.string().nullable(),
  titleEn: z.string().nullable(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().int().nullable(),
  imageUrl: z.string().nullable(),
  resolvedImageUrl: z.string().nullable(),
  imageSource: z.string().nullable(),
  imageR2Key: z.string().nullable(),
  watchersCount: z.number().int().nullable(),
  hostedImageUrl: z.string().nullable(),
});

const FAVORITES_SORT_KEYS = [
  "addedAt",
  "title",
  "seasonYear",
  "watchersCount",
] as const;
export type FavoritesSortKey = (typeof FAVORITES_SORT_KEYS)[number];

const favoritesItemsQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/, "limit must be a positive integer")
    .optional(),
  sort: z.enum(FAVORITES_SORT_KEYS).optional(),
  q: z.string().max(200).optional(),
});

const annictWorkIdParamSchema = z.object({
  annictWorkId: z.string().min(1).openapi({ example: "12345" }),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const addFavoriteUnauthorizedSchema = z.object({
  error: z.string(),
  code: z.enum(["unauthorized", "annict_token_invalid"]),
});

export const getFavoriteIdsRoute = createRoute({
  method: "get",
  path: "/ids",
  tags: ["favorites"],
  summary: "自分の推し作品 ID 一覧を軽量取得する（登録日時の降順）",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            annictWorkIds: z.array(z.number().int()),
          }),
        },
      },
      description: "推し作品 ID の一覧（登録日時の降順）",
    },
    401: jsonError("未認証"),
  },
});

export const listFavoriteItemsRoute = createRoute({
  method: "get",
  path: "/items",
  tags: ["favorites"],
  summary: "自分の推し一覧をカーソルページングで取得する",
  security: bearerAuth,
  request: { query: favoritesItemsQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            items: z.array(favoriteItemSchema),
            nextCursor: z.string().nullable(),
            totalCount: z.number().int().nonnegative(),
            allCount: z.number().int().nonnegative(),
          }),
        },
      },
      description: "推し一覧ページ",
    },
    400: jsonError("クエリが不正"),
    401: jsonError("未認証"),
  },
});

export const addFavoriteRoute = createRoute({
  method: "post",
  path: "/{annictWorkId}",
  tags: ["favorites"],
  summary: "作品を推しに登録する（冪等）",
  security: bearerAuthWithAnnict,
  request: { params: annictWorkIdParamSchema },
  responses: {
    201: {
      content: { "application/json": { schema: favoriteSchema } },
      description: "登録した推し作品",
    },
    400: jsonError("annictWorkId が不正"),
    401: {
      content: {
        "application/json": { schema: addFavoriteUnauthorizedSchema },
      },
      description: "未認証 / Annict 連携が無効",
    },
    404: jsonError("作品が見つからない"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
    503: annictSharedTokenUnavailableResponse,
  },
});

export const removeFavoriteRoute = createRoute({
  method: "delete",
  path: "/{annictWorkId}",
  tags: ["favorites"],
  summary: "推しを解除する（冪等）",
  security: bearerAuth,
  request: { params: annictWorkIdParamSchema },
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "解除した",
    },
    400: jsonError("annictWorkId が不正"),
    401: jsonError("未認証"),
  },
});
