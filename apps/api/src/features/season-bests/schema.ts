import { createRoute, z } from "@hono/zod-openapi";
import { SEASON_BEST_MAX_WORKS } from "@animeishi/shared";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";
import { WORK_RATINGS } from "@api/db/schema";

const seasonParamSchema = z.object({
  season: z
    .string()
    .regex(/^\d{4}-(winter|spring|summer|autumn)$/, "Invalid season")
    .openapi({ param: { name: "season", in: "path" }, example: "2026-autumn" }),
});

const seasonBestSaveSchema = z.object({
  annictWorkIds: z
    .array(z.number().int().positive())
    .min(1, "Select at least one work")
    .max(SEASON_BEST_MAX_WORKS, "Too many works")
    .refine((ids) => new Set(ids).size === ids.length, "Duplicate works"),
});

const seasonBestWorkSchema = z.object({
  annictWorkId: z.number(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  resolvedImageUrl: z.string().nullable(),
  hostedImageUrl: z.string().nullable(),
  state: z.enum(["WATCHING", "WATCHED"]),
  rating: z.enum(WORK_RATINGS).nullable(),
});

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

export const getSeasonBestRoute = createRoute({
  method: "get",
  path: "/{season}",
  tags: ["season-bests"],
  summary: "クールのマイベストの候補と保存済みの選択を取得する",
  description:
    "works はそのクールの視聴済み・視聴中の作品を評価の高い順（great, good, 未評価, bad。同じ評価は更新が新しい順）に並べる。" +
    "suggestedAnnictWorkIds は great・good の上位 3 本。saved は保存済みなら選んだ作品 ID（順位順）と共有トークン。",
  security: bearerAuth,
  request: { params: seasonParamSchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            season: z.string(),
            works: z.array(seasonBestWorkSchema),
            suggestedAnnictWorkIds: z.array(z.number()),
            saved: z
              .object({
                annictWorkIds: z.array(z.number()),
                shareToken: z.string(),
              })
              .nullable(),
          }),
        },
      },
      description: "候補と保存済みの選択",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const putSeasonBestRoute = createRoute({
  method: "put",
  path: "/{season}",
  tags: ["season-bests"],
  summary: "クールのマイベストを保存して共有トークンを返す",
  description:
    "選べるのはそのクールの視聴済み・視聴中の作品だけ。保存し直しても共有トークンは変わらない。",
  security: bearerAuth,
  request: {
    params: seasonParamSchema,
    body: {
      content: { "application/json": { schema: seasonBestSaveSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: z.object({ shareToken: z.string() }) },
      },
      description: "共有トークン",
    },
    400: jsonError("入力エラー・選べない作品が含まれる"),
    401: jsonError("未認証"),
  },
});
