import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { workImageUrl } from "@api/lib/catalog/workImage";
import type { AuthEnv } from "@api/middleware/auth";
import { commonRepository } from "./repository";
import { getCommonRoute } from "./schema";

const app = createOpenApiApp<AuthEnv>();
export const common = app.openapi(getCommonRoute, async (c) => {
  const db = createDb(c.env.DB);
  const repo = commonRepository(db, c.var.clerkUserId);
  const { id } = c.req.valid("param");
  if (!(await repo.isAllowed(id))) {
    return c.json({ error: "Forbidden", code: "forbidden" }, 403);
  }
  const shared = await repo.sharedSections(id);
  const data = await repo.getCommon(id, shared);
  const withImage = (works: { annictWorkId: number; title: string }[]) =>
    works.map((work) => ({
      ...work,
      hostedImageUrl: workImageUrl(c.req.url, work.annictWorkId),
    }));
  return c.json(
    {
      available: shared.watchHistory,
      watchingTogether: withImage(data.watchingTogether),
      watchedTogetherCount: data.watchedTogetherCount,
      favoriteTogether: withImage(data.favoriteTogether),
      conversationStarters: withImage(data.conversationStarters),
    },
    200,
  );
});
