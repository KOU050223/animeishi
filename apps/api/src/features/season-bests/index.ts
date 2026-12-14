import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { workImageUrl } from "@api/lib/catalog/workImage";
import {
  fetchSeasonBestCandidates,
  getMySeasonBest,
  saveMySeasonBest,
  suggestSeasonBest,
} from "./repository";
import { getSeasonBestRoute, putSeasonBestRoute } from "./schema";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const seasonBestsRoute = app
  .openapi(getSeasonBestRoute, async (c) => {
    const { season } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const userId = c.var.clerkUserId;
    const [candidates, saved] = await Promise.all([
      fetchSeasonBestCandidates(db, userId, season),
      getMySeasonBest(db, userId, season),
    ]);
    return c.json(
      {
        season,
        works: candidates.map((work) => ({
          ...work,
          hostedImageUrl: workImageUrl(c.req.url, work.annictWorkId),
        })),
        suggestedAnnictWorkIds: suggestSeasonBest(candidates),
        saved,
      },
      200,
    );
  })
  .openapi(putSeasonBestRoute, async (c) => {
    const { season } = c.req.valid("param");
    const { annictWorkIds } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const userId = c.var.clerkUserId;

    const candidates = await fetchSeasonBestCandidates(db, userId, season);
    const selectable = new Set(candidates.map((work) => work.annictWorkId));
    if (!annictWorkIds.every((id) => selectable.has(id))) {
      return c.json(
        {
          error: "Only works watched in the season can be selected",
          code: "season_best_work_not_selectable",
        },
        400,
      );
    }
    const shareToken = await saveMySeasonBest(
      db,
      userId,
      season,
      annictWorkIds,
    );
    return c.json({ shareToken }, 200);
  });

export { seasonBestsRoute };
