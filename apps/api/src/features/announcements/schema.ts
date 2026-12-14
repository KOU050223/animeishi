import { createRoute, z } from "@hono/zod-openapi";
import { errorResponseSchema } from "@api/lib/openapi";

export const CLIENT_PLATFORMS = ["ios", "web", "android"] as const;

const announcementsQuerySchema = z.object({
  platform: z.enum(CLIENT_PLATFORMS),
  appVersion: z.string().trim().min(1).optional().openapi({
    description: "アプリの版（semver）。min/max_app_version の判定に使う",
    example: "1.0.0",
  }),
});

const announcementSchema = z.object({
  id: z.number(),
  titleJa: z.string(),
  bodyJa: z.string(),
  titleEn: z.string().nullable(),
  bodyEn: z.string().nullable(),
  linkUrl: z.string().nullable(),
  startsAt: z.string(),
});

export const listAnnouncementsRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["announcements"],
  summary: "公開中のお知らせ（期間・プラットフォーム・版で絞り、古い順）",
  request: { query: announcementsQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ announcements: z.array(announcementSchema) }),
        },
      },
      description: "公開中のお知らせ",
    },
    400: {
      content: { "application/json": { schema: errorResponseSchema } },
      description: "入力エラー",
    },
  },
});
