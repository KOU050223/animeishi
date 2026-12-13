import { createRoute, z } from "@hono/zod-openapi";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";
import { ACTIVITY_TYPES } from "@api/db/schema";

const feedQuerySchema = z.object({
  cursor: z.string().regex(/^\d+$/, "Invalid cursor format").optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/, "limit must be a positive integer")
    .optional(),
});

const actorSchema = z.object({
  userId: z.string(),
  username: z.string(),
  profileImageUrl: z.string().nullable(),
});

const workSchema = z.object({
  annictWorkId: z.number().int(),
  title: z.string(),
  titleEn: z.string().nullable(),
  hostedImageUrl: z.string().nullable(),
});

const feedItemSchema = z.object({
  id: z.number().int(),
  type: z.enum(ACTIVITY_TYPES),
  createdAt: z.string(),
  actor: actorSchema,
  work: workSchema.nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
});

const feedResponseSchema = z.object({
  items: z.array(feedItemSchema),
  nextCursor: z.number().int().nullable(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const storyItemSchema = z.object({
  id: z.number().int(),
  createdAt: z.string(),
  work: workSchema.nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
});

const storyFriendSchema = z.object({
  actor: actorSchema,
  items: z.array(storyItemSchema),
});

const watchStoriesResponseSchema = z.object({
  friends: z.array(storyFriendSchema),
});

export const getFeedRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["feed"],
  summary: "フレンドの活動フィードを新しい順に取得する",
  security: bearerAuth,
  request: { query: feedQuerySchema },
  responses: {
    200: {
      content: { "application/json": { schema: feedResponseSchema } },
      description: "フレンドの活動（id 降順のカーソルページング）",
    },
    400: jsonError("クエリが不正"),
    401: jsonError("未認証"),
  },
});

export const getWatchStoriesRoute = createRoute({
  method: "get",
  path: "/stories",
  tags: ["feed"],
  summary: "直近24時間に視聴記録をつけたフレンドとその活動を取得する",
  security: bearerAuth,
  responses: {
    200: {
      content: { "application/json": { schema: watchStoriesResponseSchema } },
      description:
        "フレンドごとの watch_status 活動（ストーリー表示用。ページングなし）",
    },
    401: jsonError("未認証"),
  },
});
