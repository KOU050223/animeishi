import { createRoute, z } from "@hono/zod-openapi";
import {
  bearerAuth,
  errorResponseSchema,
  successResponseSchema,
} from "@api/lib/openapi";
import { EXCHANGE_RECORD_SOURCES } from "@api/db/schema";

const exchangeRecordSchema = z.object({
  id: z.number().int(),
  friendId: z.string(),
  source: z.enum(EXCHANGE_RECORD_SOURCES).nullable(),
  metAt: z.string(),
  placeName: z.string().nullable(),
  eventName: z.string().nullable(),
  cardSnapshotUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const recordIdParamSchema = z.object({
  recordId: z.coerce.number().int().positive().openapi({ example: 1 }),
});

const snapshotRecordIdParamSchema = z.object({
  recordId: z.string().openapi({ example: "1" }),
});

const exchangeRecordUpdateSchema = z.object({
  placeName: z
    .string()
    .max(100, "Location must be 100 characters or less")
    .nullable(),
  eventName: z
    .string()
    .max(100, "Event name must be 100 characters or less")
    .nullable(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

const exchangeRecordCreateSchema = z.object({
  friendId: z.string().min(1),
  placeName: z
    .string()
    .max(100, "Location must be 100 characters or less")
    .nullable()
    .default(null),
  eventName: z
    .string()
    .max(100, "Event name must be 100 characters or less")
    .nullable()
    .default(null),
});

export const createExchangeRecordRoute = createRoute({
  method: "post",
  path: "/",
  tags: ["exchange-records"],
  summary:
    "名刺帳から手動で「会った」記録を足す（本人のみ・自分だけの記録。フレンドでなければ 404。同日・同じ場所／イベントは既存記録にまとめる）",
  security: bearerAuth,
  request: {
    body: {
      content: { "application/json": { schema: exchangeRecordCreateSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: exchangeRecordSchema },
      },
      description: "同日・同じ場所／イベントの既存記録にまとめた",
    },
    201: {
      content: {
        "application/json": { schema: exchangeRecordSchema },
      },
      description: "作成した交換記録",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
    404: jsonError("フレンドではない"),
  },
});

export const listExchangeRecordsRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["exchange-records"],
  summary: "自分の交換記録一覧を取得する（本人のみ。相手・第三者には返さない）",
  security: bearerAuth,
  responses: {
    200: {
      content: {
        "application/json": { schema: z.array(exchangeRecordSchema) },
      },
      description: "交換記録（会った日時の降順）",
    },
    401: jsonError("未認証"),
  },
});

export const updateExchangeRecordRoute = createRoute({
  method: "put",
  path: "/{recordId}",
  tags: ["exchange-records"],
  summary: "交換記録の場所・イベントを上書きする（本人のみ。他人の記録は 404）",
  security: bearerAuth,
  request: {
    params: recordIdParamSchema,
    body: {
      content: { "application/json": { schema: exchangeRecordUpdateSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: exchangeRecordSchema } },
      description: "更新した交換記録",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
    404: jsonError("記録が存在しない（または自分の記録ではない）"),
  },
});

export const deleteExchangeRecordRoute = createRoute({
  method: "delete",
  path: "/{recordId}",
  tags: ["exchange-records"],
  summary: "交換記録を削除する（本人のみ。他人の記録は 404）",
  security: bearerAuth,
  request: { params: recordIdParamSchema },
  responses: {
    200: {
      content: { "application/json": { schema: successResponseSchema } },
      description: "削除した",
    },
    401: jsonError("未認証"),
    404: jsonError("記録が存在しない（または自分の記録ではない）"),
  },
});

export const exchangeCardSnapshotRoute = createRoute({
  method: "get",
  path: "/{recordId}/snapshot",
  tags: ["exchange-records"],
  summary: "交換当時の名刺コピーを配信する（本人のみ。他人の記録は 404）",
  security: bearerAuth,
  request: { params: snapshotRecordIdParamSchema },
  responses: {
    200: {
      content: {
        "image/png": {},
      },
      description: "名刺コピー画像",
    },
    401: jsonError("未認証"),
    404: jsonError(
      "recordId が不正・記録やコピーが存在しない（または自分の記録ではない）",
    ),
  },
});
