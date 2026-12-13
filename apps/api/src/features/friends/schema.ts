import { createRoute, z } from "@hono/zod-openapi";
import {
  bearerAuth,
  errorResponseSchema,
  successResponseSchema,
} from "@api/lib/openapi";

const friendCreateSchema = z.object({
  friendId: z.string().min(1, "friendId is required"),
  qrToken: z.string().min(1).optional(),
  offlineToken: z.string().min(1).optional(),
  scannedAt: z.string().optional(),
});

const friendSchema = z.object({
  id: z.number().int(),
  userId: z.string(),
  friendId: z.string(),
  createdAt: z.string(),
  meetingCount: z.number().int(),
  recordId: z.number().int().nullable(),
});

const friendItemSchema = z.object({
  friendId: z.string(),
  createdAt: z.string(),
  source: z.enum(["qr", "request"]).nullable(),
  username: z.string(),
  bio: z.string().nullable(),
  favoriteQuote: z.string().nullable(),
  profileImageUrl: z.string().nullable(),
  meishiSnapshotUrl: z.string().nullable(),
});

const friendIdParamSchema = z.object({
  friendId: z.string().min(1).openapi({ example: "user_xxxxxxxxxxxx" }),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

export const getFriendsRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["friends"],
  summary: "自分のフレンド一覧を取得する",
  security: bearerAuth,
  responses: {
    200: {
      content: { "application/json": { schema: z.array(friendItemSchema) } },
      description: "フレンド一覧（登録日時の降順）",
    },
    401: jsonError("未認証"),
  },
});

const qrTokenSchema = z.object({
  token: z.string(),
  expiresAt: z.number().int(),
  offlineToken: z.string(),
  offlineExpiresAt: z.number().int(),
});

export const getQrTokenRoute = createRoute({
  method: "get",
  path: "/qr-token",
  tags: ["friends"],
  summary:
    "対面 QR 交換用のトークンを発行する（自分の QR に埋め込む。qt は約 5 分、ot は 24 時間有効）",
  security: bearerAuth,
  responses: {
    200: {
      content: { "application/json": { schema: qrTokenSchema } },
      description: "発行したトークン",
    },
    401: jsonError("未認証"),
  },
});

export const addFriendRoute = createRoute({
  method: "post",
  path: "/",
  tags: ["friends"],
  summary:
    "対面 QR 交換でフレンドを即時追加する（双方向・冪等。qrToken または offlineToken 必須。既フレンドとの再交換は再会として記録）",
  security: bearerAuth,
  request: {
    body: {
      content: { "application/json": { schema: friendCreateSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      content: { "application/json": { schema: friendSchema } },
      description: "追加したフレンド",
    },
    400: jsonError("自分自身の追加・入力エラー"),
    401: jsonError("未認証"),
    403: {
      content: {
        "application/json": {
          schema: errorResponseSchema.extend({
            code: z.enum(["qr_exchange_required", "friend_add_not_allowed"]),
          }),
        },
      },
      description:
        "ブロック関係にある相手 / qrToken・offlineToken が無い・無効・期限切れ",
    },
    404: jsonError("対象ユーザーが存在しない"),
  },
});

const friendNoteSchema = z.object({
  body: z.string().nullable(),
  updatedAt: z.string().nullable(),
});

const friendNoteUpdateSchema = z.object({
  body: z.string().max(500, "Note must be 500 characters or less"),
});

export const getFriendNoteRoute = createRoute({
  method: "get",
  path: "/{friendId}/note",
  tags: ["friends"],
  summary:
    "相手の私用メモを取得する（名刺帳・本人のみ。フレンドでなければ 404）",
  security: bearerAuth,
  request: { params: friendIdParamSchema },
  responses: {
    200: {
      content: { "application/json": { schema: friendNoteSchema } },
      description: "私用メモ（未作成なら body/updatedAt は null）",
    },
    401: jsonError("未認証"),
    404: jsonError("フレンドではない（またはユーザーが存在しない）"),
  },
});

export const putFriendNoteRoute = createRoute({
  method: "put",
  path: "/{friendId}/note",
  tags: ["friends"],
  summary:
    "相手の私用メモを上書き保存する（500 文字まで。空文字は削除。フレンドでなければ 404）",
  security: bearerAuth,
  request: {
    params: friendIdParamSchema,
    body: {
      content: { "application/json": { schema: friendNoteUpdateSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: friendNoteSchema } },
      description: "保存したメモ（空文字なら削除され body/updatedAt は null）",
    },
    400: jsonError("メモが 500 文字を超えるなどの入力エラー"),
    401: jsonError("未認証"),
    404: jsonError("フレンドではない（またはユーザーが存在しない）"),
  },
});

const FRIEND_UPDATE_TYPES = [
  "watch_status",
  "favorite_added",
  "meishi_updated",
] as const;
export type FriendUpdateType = (typeof FRIEND_UPDATE_TYPES)[number];

const friendUpdateItemSchema = z.object({
  id: z.number().int().nullable(),
  type: z.enum(FRIEND_UPDATE_TYPES),
  createdAt: z.string(),
  work: z
    .object({
      annictWorkId: z.number().int(),
      title: z.string(),
      titleEn: z.string().nullable(),
      hostedImageUrl: z.string().nullable(),
    })
    .nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
});

const friendUpdatesResponseSchema = z.object({
  items: z.array(friendUpdateItemSchema),
});

export const getFriendUpdatesRoute = createRoute({
  method: "get",
  path: "/{friendId}/updates",
  tags: ["friends"],
  summary:
    "名刺帳の相手の近況を新しい順に取得する（フレンドでなければ 404、相手が非公開なら空）",
  security: bearerAuth,
  request: { params: friendIdParamSchema },
  responses: {
    200: {
      content: { "application/json": { schema: friendUpdatesResponseSchema } },
      description:
        "近況（今期作品の視聴ステータス・推しの変更・名刺の更新）を新しい順に最大件数まで",
    },
    401: jsonError("未認証"),
    404: jsonError("フレンドではない（またはユーザーが存在しない）"),
  },
});

export const removeFriendRoute = createRoute({
  method: "delete",
  path: "/{friendId}",
  tags: ["friends"],
  summary: "フレンドを解除する（双方向・冪等）",
  security: bearerAuth,
  request: { params: friendIdParamSchema },
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "解除した",
    },
    401: jsonError("未認証"),
  },
});
