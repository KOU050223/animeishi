import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import type { WorkRatingValue } from "@api/db/schema";
import { workRatingsRepository } from "./repository";
import {
  deleteWorkRatingRoute,
  getWorkRatingRoute,
  putWorkRatingRoute,
} from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import { worksRepository } from "../works/repository";
import {
  fetchAnnictViewerWorkRating,
  fetchAnnictWorkByAnnictId,
} from "@api/lib/annict/client";
import { resolveAnnictToken } from "@api/lib/annict/middleware";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const ANNICT_RATING_TO_WORK_RATING: Record<string, WorkRatingValue> = {
  GREAT: "great",
  GOOD: "good",
  AVERAGE: "bad",
  BAD: "bad",
};

async function fetchAnnictInitialRating(
  c: Context,
  annictWorkId: number,
): Promise<WorkRatingValue | null> {
  const token = await resolveAnnictToken(c);
  if (!token) return null;
  try {
    const state = await fetchAnnictViewerWorkRating(token, annictWorkId);
    return state ? (ANNICT_RATING_TO_WORK_RATING[state] ?? null) : null;
  } catch {
    return null;
  }
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const workRatings = app
  .openapi(getWorkRatingRoute, async (c) => {
    const { annictWorkId } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workRatingsRepository(db, c.var.clerkUserId);

    const row = await repo.getMyRating(annictWorkId);
    if (row) {
      return c.json({ rating: row.rating, annictRating: null }, 200);
    }
    const annictRating = await fetchAnnictInitialRating(c, annictWorkId);
    return c.json({ rating: null, annictRating }, 200);
  })
  .openapi(putWorkRatingRoute, async (c) => {
    const { annictWorkId } = c.req.valid("param");
    const { rating } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const worksRepo = worksRepository(db);

    const existing = await worksRepo.getAnnictWorkById(annictWorkId);
    if (!existing) {
      const token = await resolveAnnictToken(c);
      if (!token) {
        return c.json({ error: "Work not found", code: "work_not_found" }, 404);
      }
      const resolved = await fetchAnnictWorkByAnnictId(token, annictWorkId);
      if (!resolved) {
        return c.json({ error: "Work not found", code: "work_not_found" }, 404);
      }
      await worksRepo.upsertAnnictWork({
        annictWorkId: resolved.annictWorkId,
        nodeId: resolved.nodeId,
        title: resolved.title,
        titleKana: resolved.titleKana,
        titleEn: resolved.titleEn,
        seasonName: resolved.seasonName,
        seasonYear: resolved.seasonYear,
        imageUrl: resolved.imageUrl,
        watchersCount: resolved.watchersCount ?? null,
        updatedAt: new Date(),
      });
    }

    const row = await workRatingsRepository(
      db,
      c.var.clerkUserId,
    ).upsertMyRating(annictWorkId, rating);
    return c.json({ annictWorkId: row.annictWorkId, rating: row.rating }, 200);
  })
  .openapi(deleteWorkRatingRoute, async (c) => {
    const { annictWorkId } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    await workRatingsRepository(db, c.var.clerkUserId).deleteMyRating(
      annictWorkId,
    );
    return c.json({ success: true }, 200);
  });

export { workRatings };
