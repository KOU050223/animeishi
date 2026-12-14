import { createOpenApiApp } from "@api/lib/openapi";
import { createDb } from "@api/db/client";
import { sharedAnnictReadToken } from "@api/lib/annict/middleware";
import { createAnnictWorkCatalog } from "@api/lib/annict/workCatalog";
import { worksRepository } from "./repository";
import { publicSeasonWorksRoute } from "./schema";
import { attachResolvedImages, searchSeasonWorksForPublic } from "./service";

export const publicWorks = createOpenApiApp<{
  Bindings: { DB: D1Database; ANNICT_SHARED_READ_TOKEN?: string };
}>().openapi(publicSeasonWorksRoute, async (c) => {
  const token = sharedAnnictReadToken(c);
  if (!token) {
    return c.json(
      {
        error: "Annict shared read token is unavailable",
        code: "annict_shared_token_unavailable",
      },
      503,
    );
  }
  const { season, after } = c.req.valid("query");
  const catalog = createAnnictWorkCatalog(token, "shared");
  const result = await searchSeasonWorksForPublic(
    catalog,
    season,
    after ?? null,
  );
  const repo = worksRepository(createDb(c.env.DB));
  const enriched = await attachResolvedImages(repo, result.works, c.req.url);
  return c.json({ ...result, works: enriched }, 200);
});
