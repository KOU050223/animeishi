import { createRoute, z } from "@hono/zod-openapi";
import {
  bearerAuth,
  errorResponseSchema,
  successResponseSchema,
} from "@api/lib/openapi";
import { FRIEND_THANKS_PRESET_KEYS } from "@api/db/schema";

const FRIEND_THANKS_BODY_MAX_LENGTH = 60;

const thanksItemBase = {
  id: z.number().int(),
  userId: z.string(),
  username: z.string(),
  profileImageUrl: z.string().nullable(),
  presetKey: z.enum(FRIEND_THANKS_PRESET_KEYS),
  body: z.string().nullable(),
  createdAt: z.string(),
};

const receivedThanksItemSchema = z.object({
  ...thanksItemBase,
  readAt: z.string().nullable(),
});

const sentThanksItemSchema = z.object(thanksItemBase);

const thanksIdParamSchema = z.object({
  thanksId: z.coerce.number().int().positive().openapi({ example: 1 }),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const friendThanksListSchema = z.object({
  received: z.array(receivedThanksItemSchema),
  sent: z.array(sentThanksItemSchema),
});

export const getFriendThanksRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["friend-thanks"],
  summary: "届いた・送ったお礼の一覧を取得する（本人のみ。第三者には返さない）",
  security: bearerAuth,
  responses: {
    200: {
      content: { "application/json": { schema: friendThanksListSchema } },
      description: "届いたお礼（received）と送ったお礼（sent）、各新しい順",
    },
    401: jsonError("未認証"),
  },
});

const friendThanksSendSchema = z.object({
  friendId: z.string().min(1, "friendId is required"),
  presetKey: z.enum(FRIEND_THANKS_PRESET_KEYS),
  body: z
    .string()
    .max(
      FRIEND_THANKS_BODY_MAX_LENGTH,
      `Message must be ${FRIEND_THANKS_BODY_MAX_LENGTH} characters or less`,
    )
    .refine((s) => !/[\r\n]/.test(s), "Newlines are not allowed")
    .nullable()
    .default(null),
});

export const sendFriendThanksRoute = createRoute({
  method: "post",
  path: "/",
  tags: ["friend-thanks"],
  summary:
    "フレンドにお礼を送る（定型文 1 つ＋任意の 1 行。日本時間の 1 日 1 通まで。フレンドでなければ 404、同日再送は 409）",
  security: bearerAuth,
  request: {
    body: {
      content: { "application/json": { schema: friendThanksSendSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      content: { "application/json": { schema: sentThanksItemSchema } },
      description: "送ったお礼",
    },
    400: jsonError("入力エラー（定型文キー・ひとことの形式）"),
    401: jsonError("未認証"),
    404: jsonError("フレンドではない（ブロック関係も含む）"),
    409: {
      content: {
        "application/json": {
          schema: errorResponseSchema.extend({
            code: z.literal("daily_limit"),
          }),
        },
      },
      description: "同じ相手へ日本時間の同日に再送した",
    },
  },
});

const friendThanksReadSchema = z.object({
  friendId: z.string().min(1).optional(),
});

export const readFriendThanksRoute = createRoute({
  method: "post",
  path: "/read",
  tags: ["friend-thanks"],
  summary:
    "届いたお礼を既読にする（friendId 指定でその相手からの分だけ。受け手本人のみ）",
  security: bearerAuth,
  request: {
    body: {
      content: { "application/json": { schema: friendThanksReadSchema } },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "既読にした",
    },
    401: jsonError("未認証"),
  },
});

export const deleteFriendThanksRoute = createRoute({
  method: "delete",
  path: "/{thanksId}",
  tags: ["friend-thanks"],
  summary: "送ったお礼を取り消す（送り手本人のみ。他人のお礼は 404）",
  security: bearerAuth,
  request: { params: thanksIdParamSchema },
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "削除した",
    },
    401: jsonError("未認証"),
    404: jsonError("お礼が存在しない（または自分が送ったものではない）"),
  },
});
