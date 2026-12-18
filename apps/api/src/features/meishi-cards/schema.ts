import { createRoute, z } from "@hono/zod-openapi";
import {
  meishiCardIdSchema,
  meishiCardNameSchema,
  meishiDocumentSchema,
} from "@animeishi/shared/meishi-schema";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";

const cardIdParamSchema = z.object({
  id: meishiCardIdSchema.openapi({
    param: { name: "id", in: "path" },
    example: "card-legacy",
  }),
});

const meishiCardResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  document: meishiDocumentSchema,
  revision: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const putMeishiCardBodySchema = z.object({
  name: meishiCardNameSchema,
  document: meishiDocumentSchema,
  baseRevision: z.number().int().min(1).optional(),
});

const putMeishiDefaultBodySchema = z.object({
  cardId: meishiCardIdSchema.nullable(),
});

const meishiCardConflictSchema = errorResponseSchema.extend({
  code: z.literal("meishi_card_conflict"),
  card: meishiCardResponseSchema.nullable(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

export const getMeishiCardsRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["meishi"],
  summary: "自分の名刺一覧と既定の名刺 ID を取得する",
  description:
    "名刺は更新日時（updatedAt）の新しい順、同値時は ID 降順で返す。",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            cards: z.array(meishiCardResponseSchema),
            defaultCardId: z.string().nullable(),
          }),
        },
      },
      description: "名刺一覧と既定の名刺 ID",
    },
    401: jsonError("未認証"),
  },
});

export const putMeishiCardRoute = createRoute({
  method: "put",
  path: "/{id}",
  tags: ["meishi"],
  summary: "名刺を作成または更新する",
  description:
    "新規作成は baseRevision なしで送り、更新は前回の revision を baseRevision に指定する。" +
    "サーバ側の revision と一致しない場合、または新規作成時に同名刺 ID が既に存在する場合は 409 を返し、" +
    "本文の card にサーバ側の最新の名刺（削除済みなら null）を含める。" +
    "1 ユーザーあたり最大 20 枚、document は UTF-8 で 32KB まで。",
  security: bearerAuth,
  request: {
    params: cardIdParamSchema,
    body: {
      content: { "application/json": { schema: putMeishiCardBodySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ card: meishiCardResponseSchema }),
        },
      },
      description: "更新後の名刺",
    },
    201: {
      content: {
        "application/json": {
          schema: z.object({ card: meishiCardResponseSchema }),
        },
      },
      description: "新規作成した名刺",
    },
    400: jsonError(
      "入力エラー・document サイズ超過（meishi_document_too_large）・上限到達（meishi_card_limit）",
    ),
    401: jsonError("未認証"),
    409: {
      content: {
        "application/json": { schema: meishiCardConflictSchema },
      },
      description: "revision 競合（サーバ側の最新の名刺を返す）",
    },
  },
});

export const deleteMeishiCardRoute = createRoute({
  method: "delete",
  path: "/{id}",
  tags: ["meishi"],
  summary: "名刺を削除する",
  description:
    "既定の名刺を削除した場合は残っている最古の名刺（無ければ null）を既定に繰り上げる。" +
    "存在しない ID を指定してもべき等に 200 を返す。",
  security: bearerAuth,
  request: { params: cardIdParamSchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ defaultCardId: z.string().nullable() }),
        },
      },
      description: "削除後の既定の名刺 ID",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const putMeishiDefaultRoute = createRoute({
  method: "put",
  path: "/",
  tags: ["meishi"],
  summary: "既定の名刺を変更する",
  description: "指定した名刺 ID を自分の既定の名刺にする（null で解除）。",
  security: bearerAuth,
  request: {
    body: {
      content: { "application/json": { schema: putMeishiDefaultBodySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ defaultCardId: z.string().nullable() }),
        },
      },
      description: "更新後の既定の名刺 ID",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
    404: jsonError("指定した名刺が存在しない（meishi_card_not_found）"),
  },
});
