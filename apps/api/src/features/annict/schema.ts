import { createRoute, z } from "@hono/zod-openapi";
import {
  bearerAuth,
  bearerAuthWithAnnict,
  errorResponseSchema,
} from "@api/lib/openapi";

// redirect_uri はトークン交換時の検証に使われるため、モバイルが実際に使った値を
// そのまま送る（Annict アプリ設定に登録済みの deep link）。
const annictExchangeBaseSchema = z.object({
  code: z.string().trim().min(1, "Authorization code is required"),
  redirectUri: z
    .string()
    .trim()
    .min(1, "redirect_uri is required")
    .url("Invalid redirect_uri format"),
});

export const annictExchangeWebSchema = annictExchangeBaseSchema;

// アクセストークンを応答に載せるのはネイティブだけ。Web の redirect_uri で
// 呼ばれたら拒否し、ブラウザにトークンを渡さない。
export const annictExchangeNativeSchema = annictExchangeBaseSchema.refine(
  (v) => !/^https?:\/\//.test(v.redirectUri),
  {
    error: "Use /exchange/web for a Web redirect_uri",
    path: ["redirectUri"],
  },
);

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const annictExchangeWebResponseSchema = z.object({
  connected: z.boolean(),
  scope: z.string(),
  annictUserId: z.number(),
});

const annictExchangeNativeResponseSchema = z.object({
  accessToken: z.string(),
  scope: z.string(),
  annictUserId: z.number(),
});

export const annictExchangeWebRoute = createRoute({
  method: "post",
  path: "/exchange/web",
  tags: ["annict"],
  summary: "Annict の認可コードを交換し、トークンを暗号化して保存する（Web）",
  security: bearerAuth,
  request: {
    body: {
      content: { "application/json": { schema: annictExchangeWebSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: annictExchangeWebResponseSchema },
      },
      description: "連携済み",
    },
    400: jsonError("入力エラー・認可コードが不正または期限切れ"),
    401: jsonError("未認証"),
    500: jsonError("Annict 連携が構成されていない"),
    502: jsonError("Annict の障害"),
  },
});

export const annictExchangeNativeRoute = createRoute({
  method: "post",
  path: "/exchange/native",
  tags: ["annict"],
  summary: "Annict の認可コードをアクセストークンに交換して返す（ネイティブ）",
  security: bearerAuth,
  request: {
    body: {
      content: {
        "application/json": { schema: annictExchangeNativeSchema },
      },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: annictExchangeNativeResponseSchema },
      },
      description: "アクセストークン",
    },
    400: jsonError("入力エラー・認可コードが不正または期限切れ"),
    401: jsonError("未認証"),
    500: jsonError("Annict 連携が構成されていない"),
    502: jsonError("Annict の障害"),
  },
});

export const annictDisconnectRoute = createRoute({
  method: "post",
  path: "/disconnect",
  tags: ["annict"],
  summary: "Web 連携を解除する（保存済みトークンを削除）",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ connected: z.boolean() }),
        },
      },
      description: "解除した",
    },
    401: jsonError("未認証"),
  },
});

export const getAnnictConnectionRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["annict"],
  summary: "Annict の連携状態を確認する",
  security: bearerAuthWithAnnict,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.union([
            z.object({ connected: z.boolean() }),
            z.object({
              connected: z.boolean(),
              annictUserId: z.number(),
              scope: z.array(z.string()),
            }),
          ]),
        },
      },
      description: "連携状態（トークン失効時も connected:false）",
    },
    401: jsonError("未認証"),
  },
});
