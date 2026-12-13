import { createRoute, z } from "@hono/zod-openapi";
import { requireAuth } from "@api/middleware/auth";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";

export const CREDIT_WORKS_PAGE_LIMIT = 30;

const params = z.object({
  annictId: z.coerce.number().int().positive(),
});

const query = z.object({
  cursor: z.string().regex(/^\d+$/, "Invalid cursor format").optional(),
});

const creditWorkSchema = z.object({
  annictWorkId: z.number(),
  title: z.string(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().nullable(),
  hostedImageUrl: z.string().nullable(),
  /** スタッフとしての役職（例: 監督） */
  roles: z.array(z.string()),
  /** キャストとして演じたキャラクター名 */
  characters: z.array(z.string()),
});

const creditWorksResponse = {
  200: {
    content: {
      "application/json": {
        schema: z.object({
          /** クレジット上の名前。まだ取り込んでいなければ null */
          name: z.string().nullable(),
          items: z.array(creditWorkSchema),
          nextCursor: z.string().nullable(),
        }),
      },
    },
    description: "関わった作品（放送の新しい順）",
  },
  400: {
    content: { "application/json": { schema: errorResponseSchema } },
    description: "入力エラー",
  },
  401: {
    content: { "application/json": { schema: errorResponseSchema } },
    description: "未認証",
  },
};

const description =
  "Annict の作品を Cron で巡回して貯めたクレジットから引く。取り込み前の作品は出ない。";

export const personWorksRoute = createRoute({
  method: "get",
  path: "/people/{annictId}/works",
  tags: ["credits"],
  summary: "人物（スタッフ・声優）が関わった作品の一覧を取得する",
  description,
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: { params, query },
  responses: creditWorksResponse,
});

export const organizationWorksRoute = createRoute({
  method: "get",
  path: "/organizations/{annictId}/works",
  tags: ["credits"],
  summary: "団体（制作会社など）が関わった作品の一覧を取得する",
  description,
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: { params, query },
  responses: creditWorksResponse,
});
