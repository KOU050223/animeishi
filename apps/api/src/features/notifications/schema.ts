import { createRoute, z } from "@hono/zod-openapi";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";
import { PUSH_PLATFORMS } from "@api/db/schema";

const expoPushTokenSchema = z
  .string()
  .regex(/^Expo(nent)?PushToken\[[^\]]+\]$/, "Invalid Expo push token")
  .max(200)
  .openapi({ example: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" });

const notificationSettingsSchema = z.object({
  enabled: z.boolean(),
  friendActivity: z.boolean(),
  friendRequests: z.boolean(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const successSchema = z.object({ success: z.literal(true) });

export const registerPushTokenRoute = createRoute({
  method: "put",
  path: "/",
  tags: ["notifications"],
  summary: "端末の Expo Push Token を登録する",
  description:
    "同じトークンが別のユーザーで登録済みなら、このユーザーに付け替える（同じ端末でアカウントを切り替えたとき）。",
  security: bearerAuth,
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            token: expoPushTokenSchema,
            platform: z.enum(PUSH_PLATFORMS),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: successSchema } },
      description: "登録した",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const deletePushTokenRoute = createRoute({
  method: "delete",
  path: "/",
  tags: ["notifications"],
  summary: "端末の Expo Push Token を削除する",
  description:
    "ログアウトの前にアプリが呼ぶ。自分のものでないトークンや登録されていないトークンを渡しても成功を返す。",
  security: bearerAuth,
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({ token: z.string().min(1).max(200) }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: successSchema } },
      description: "削除した",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const getNotificationSettingsRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["notifications"],
  summary: "プッシュ通知の設定を取得する",
  description: "一度も変えていなければすべて true を返す。",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": { schema: notificationSettingsSchema },
      },
      description: "通知の設定",
    },
    401: jsonError("未認証"),
  },
});

export const updateNotificationSettingsRoute = createRoute({
  method: "put",
  path: "/",
  tags: ["notifications"],
  summary: "プッシュ通知の設定を変える",
  description:
    "渡した項目だけを変える。enabled が false なら種類ごとの設定に関わらず送らない。",
  security: bearerAuth,
  request: {
    body: {
      content: {
        "application/json": { schema: notificationSettingsSchema.partial() },
      },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: notificationSettingsSchema },
      },
      description: "変更後の設定",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});
