import { createRoute, z } from "@hono/zod-openapi";

const appRequirementsResponseSchema = z.object({
  minAppVersion: z.string().nullable().openapi({
    example: "1.0.0",
    description:
      "これより古いアプリの版は更新を求める。null のときは確認しない",
  }),
});

export const getAppRequirementsRoute = createRoute({
  method: "get",
  path: "/requirements",
  tags: ["app"],
  summary: "アプリの動作要件（強制アップデートの最低版）",
  responses: {
    200: {
      content: {
        "application/json": { schema: appRequirementsResponseSchema },
      },
      description: "動作要件",
    },
  },
});
