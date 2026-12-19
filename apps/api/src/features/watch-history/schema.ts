import { createRoute, z } from "@hono/zod-openapi";
import { requireAnnictToken } from "@api/lib/annict/middleware";
import {
  annictRateLimitedResponse,
  annictUpstreamErrorResponse,
  bearerAuth,
  bearerAuthWithAnnict,
  errorResponseSchema,
  successResponseSchema,
} from "@api/lib/openapi";
import { WATCH_HISTORY_BULK_MAX_ENTRIES } from "@animeishi/shared";
import { WATCH_STATES } from "./schema.db";
import { ANNICT_STATUS_STATES } from "@api/lib/annict/statusState";

export const watchHistoryUpsertSchema = z.object({
  state: z.enum(ANNICT_STATUS_STATES, {
    error: () => "Invalid status",
  }),
});

const watchHistoryBulkSchema = z.object({
  entries: z
    .array(
      z.object({
        annictWorkId: z.number().int().positive(),
        state: z.enum(ANNICT_STATUS_STATES, {
          error: () => "Invalid status",
        }),
      }),
    )
    .min(1)
    .max(
      WATCH_HISTORY_BULK_MAX_ENTRIES,
      `Up to ${WATCH_HISTORY_BULK_MAX_ENTRIES} works per request`,
    ),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const annictWorkIdPathSchema = z.object({
  annictWorkId: z.string().openapi({ example: "12345" }),
});

const watchHistoryEntrySchema = z.object({
  id: z.number(),
  userId: z.string(),
  annictWorkId: z.number(),
  state: z.enum(WATCH_STATES),
  updatedAt: z.string(),
});

const watchHistoryWithWorkSchema = watchHistoryEntrySchema.extend({
  title: z.string(),
  titleKana: z.string().nullable(),
  titleEn: z.string().nullable(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().nullable(),
  imageUrl: z.string().nullable(),
  resolvedImageUrl: z.string().nullable(),
  imageSource: z.string().nullable(),
  imageR2Key: z.string().nullable(),
  watchersCount: z.number().nullable(),
  genres: z.array(z.string()).nullable(),
  hostedImageUrl: z.string().nullable(),
});

const shareTokenResponse = (description: string) => ({
  content: {
    "application/json": {
      schema: z.object({ shareToken: z.string().nullable() }),
    },
  },
  description,
});

const seasonQuerySchema = z.object({
  season: z
    .string()
    .regex(/^\d{4}-(winter|spring|summer|autumn)$/, "Invalid season format")
    .openapi({ example: "2026-autumn" }),
});

const watchHistoryProgressItemSchema = z.object({
  annictWorkId: z.number().int(),
  watchedEpisodesCount: z.number().int().nonnegative(),
  episodesCount: z.number().int().nonnegative(),
});

export const getWatchHistoryProgressRoute = createRoute({
  method: "get",
  path: "/progress",
  tags: ["watch-histories"],
  summary: "指定シーズンで視聴中の作品の視聴話数と全話数を取得する",
  security: bearerAuthWithAnnict,
  middleware: [requireAnnictToken] as const,
  request: { query: seasonQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            items: z.array(watchHistoryProgressItemSchema),
          }),
        },
      },
      description: "視聴中作品ごとの話数進捗",
    },
    400: jsonError("クエリが不正"),
    401: jsonError("未認証・Annict 未連携"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
  },
});

const watchHistoryIndexItemSchema = z.object({
  annictWorkId: z.number().int(),
  state: z.enum(WATCH_STATES),
});

const WATCH_HISTORY_SORT_KEYS = [
  "updatedAt",
  "seasonYear",
  "watchersCount",
] as const;
export type WatchHistorySortKey = (typeof WATCH_HISTORY_SORT_KEYS)[number];

const watchHistoryItemsQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/, "limit must be a positive integer")
    .optional(),
  sort: z.enum(WATCH_HISTORY_SORT_KEYS).optional(),
  states: z
    .string()
    .min(1)
    .refine(
      (val) =>
        val
          .split(",")
          .every((part) =>
            (WATCH_STATES as readonly string[]).includes(part.trim()),
          ),
      "Invalid states",
    )
    .optional(),
  decade: z
    .union([z.literal("unknown"), z.string().regex(/^\d{3}0$/)])
    .optional(),
  season: z
    .string()
    .regex(/^\d{4}-(winter|spring|summer|autumn)$/, "Invalid season format")
    .optional(),
  q: z.string().max(200).optional(),
});

const watchHistorySummaryQuerySchema = z.object({
  year: z
    .string()
    .regex(/^\d{4}$/, "Invalid year")
    .optional(),
  tzOffsetMinutes: z
    .string()
    .regex(/^-?\d+$/, "Invalid tzOffsetMinutes")
    .refine((val) => {
      const n = Number(val);
      return Number.isSafeInteger(n) && n >= -840 && n <= 840;
    }, "tzOffsetMinutes out of range")
    .optional(),
});

const watchHistoryGenreStatSchema = z.object({
  genre: z.string(),
  count: z.number().int().nonnegative(),
  percent: z.number().int().min(0).max(100),
  barPercent: z.number().int().min(0).max(100),
});

const watchHistorySummaryResponseSchema = z.object({
  totalCount: z.number().int().nonnegative(),
  statusCounts: z.object({
    WATCHING: z.number().int().nonnegative(),
    WATCHED: z.number().int().nonnegative(),
    WANNA_WATCH: z.number().int().nonnegative(),
    ON_HOLD: z.number().int().nonnegative(),
    STOP_WATCHING: z.number().int().nonnegative(),
  }),
  completionRate: z.number().int().min(0).max(100).nullable(),
  topGenres: z.array(watchHistoryGenreStatSchema),
  decades: z.array(z.union([z.number().int(), z.literal("unknown")])),
  currentYear: z.number().int(),
  yearlyTotal: z.number().int().nonnegative(),
  monthlyCounts: z.array(z.number().int().nonnegative()).length(12),
});

export const getWatchHistoryIndexRoute = createRoute({
  method: "get",
  path: "/states",
  tags: ["watch-histories"],
  summary:
    "自分の視聴履歴を軽量一覧で取得する（Annict のライブラリと同期してから返す）",
  security: bearerAuthWithAnnict,
  middleware: [requireAnnictToken] as const,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            items: z.array(watchHistoryIndexItemSchema),
          }),
        },
      },
      description: "作品 ID と視聴ステータスの一覧（更新日時の降順）",
    },
    401: jsonError("未認証・Annict 未連携"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
  },
});

export const listWatchHistoryItemsRoute = createRoute({
  method: "get",
  path: "/items",
  tags: ["watch-histories"],
  summary: "自分の視聴履歴をカーソルページングで取得する",
  security: bearerAuth,
  request: { query: watchHistoryItemsQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            items: z.array(watchHistoryWithWorkSchema),
            nextCursor: z.string().nullable(),
            totalCount: z.number().int().nonnegative(),
            allCount: z.number().int().nonnegative(),
          }),
        },
      },
      description: "視聴履歴ページ",
    },
    400: jsonError("クエリが不正"),
    401: jsonError("未認証"),
  },
});

export const getWatchHistorySummaryRoute = createRoute({
  method: "get",
  path: "/summary",
  tags: ["watch-histories"],
  summary: "自分の視聴履歴の集計サマリーを取得する",
  security: bearerAuth,
  request: { query: watchHistorySummaryQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: watchHistorySummaryResponseSchema,
        },
      },
      description: "視聴履歴の集計サマリー",
    },
    400: jsonError("クエリが不正"),
    401: jsonError("未認証"),
  },
});

export const upsertWatchHistoryRoute = createRoute({
  method: "put",
  path: "/{annictWorkId}",
  tags: ["watch-histories"],
  summary: "作品の視聴ステータスを設定する（Annict にも反映）",
  security: bearerAuthWithAnnict,
  middleware: [requireAnnictToken] as const,
  request: {
    params: annictWorkIdPathSchema,
    body: {
      content: { "application/json": { schema: watchHistoryUpsertSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: watchHistoryWithWorkSchema } },
      description: "保存した視聴記録",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証・Annict 未連携"),
    404: jsonError("作品が見つからない"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
  },
});

export const bulkWatchHistoryRoute = createRoute({
  method: "post",
  path: "/bulk",
  tags: ["watch-histories"],
  summary: "複数作品の視聴ステータスをまとめて設定する",
  description:
    "作品ごとの成否を results で返す。Annict のトークン失効を検知したら残りを aborted として打ち切る。",
  security: bearerAuthWithAnnict,
  middleware: [requireAnnictToken] as const,
  request: {
    body: {
      content: { "application/json": { schema: watchHistoryBulkSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            results: z.array(
              z.union([
                z.object({ annictWorkId: z.number(), ok: z.literal(true) }),
                z.object({
                  annictWorkId: z.number(),
                  ok: z.literal(false),
                  error: z.string(),
                }),
              ]),
            ),
            aborted: z.boolean(),
            elapsedMs: z.number(),
          }),
        },
      },
      description: "作品ごとの結果（入力順）",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証・Annict 未連携"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
  },
});

export const getWatchHistoryShareRoute = createRoute({
  method: "get",
  path: "/share",
  tags: ["watch-histories"],
  summary: "視聴記録の共有トークンを取得する",
  security: bearerAuth,
  responses: {
    200: shareTokenResponse("共有トークン（未共有なら null）"),
    401: jsonError("未認証"),
  },
});

export const shareWatchHistoryRoute = createRoute({
  method: "post",
  path: "/share",
  tags: ["watch-histories"],
  summary:
    "視聴記録を共有する（共有トークンを発行。発行済みなら同じものを返す）",
  security: bearerAuth,
  responses: {
    200: shareTokenResponse("共有トークン"),
    401: jsonError("未認証"),
    404: jsonError("ユーザーが存在しない"),
  },
});

export const unshareWatchHistoryRoute = createRoute({
  method: "delete",
  path: "/share",
  tags: ["watch-histories"],
  summary: "視聴記録の共有をやめる（共有トークンを失効）",
  security: bearerAuth,
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "共有をやめた",
    },
    401: jsonError("未認証"),
    404: jsonError("ユーザーが存在しない"),
  },
});

export const deleteWatchHistoryRoute = createRoute({
  method: "delete",
  path: "/{annictWorkId}",
  tags: ["watch-histories"],
  summary: "作品の視聴ステータスを外す（Annict でも未設定に戻す）",
  security: bearerAuthWithAnnict,
  middleware: [requireAnnictToken] as const,
  request: { params: annictWorkIdPathSchema },
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "外した",
    },
    400: jsonError("annictWorkId が不正"),
    401: jsonError("未認証・Annict 未連携"),
    404: jsonError("作品が見つからない"),
    429: annictRateLimitedResponse,
    502: annictUpstreamErrorResponse,
  },
});
