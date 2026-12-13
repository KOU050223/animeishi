import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { favoritesRepository } from "./repository";
import { feedRepository } from "../feed/repository";
import { worksRepository } from "../works/repository";
import {
  addFavoriteRoute,
  getFavoritesRoute,
  removeFavoriteRoute,
} from "./schema";
import { createDb } from "@api/db/client";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { resolveAnnictWorkCatalog } from "@api/lib/annict/middleware";
import { createOpenApiApp } from "@api/lib/openapi";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const favorites = app
  .openapi(getFavoritesRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = favoritesRepository(db, c.var.clerkUserId);
    const data = await repo.getMyFavorites();
    return c.json(
      data.map((row) => ({
        ...row,
        hostedImageUrl: workImageUrl(c.req.url, row.annictWorkId),
      })),
      200,
    );
  })
  .openapi(addFavoriteRoute, async (c) => {
    const { annictWorkId: rawId } = c.req.valid("param");
    const annictWorkId = Number(rawId);
    if (!Number.isSafeInteger(annictWorkId) || annictWorkId <= 0) {
      return c.json(
        { error: "Invalid annictWorkId", code: "invalid_annict_work_id" },
        400,
      );
    }

    const db = createDb(getBindings(c).DB);
    const repo = favoritesRepository(db, c.var.clerkUserId);
    const worksRepo = worksRepository(db);

    const existing = await worksRepo.getAnnictWorkById(annictWorkId);
    if (!existing) {
      const catalog = await resolveAnnictWorkCatalog(c);
      if (!catalog) {
        return c.json({ error: "Work not found", code: "work_not_found" }, 404);
      }
      const resolved = await catalog.fetchWork(annictWorkId);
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

    const { favorite, inserted } = await repo.addFavorite(annictWorkId);
    if (inserted) {
      await feedRepository(db, c.var.clerkUserId).recordActivity({
        type: "favorite_added",
        annictWorkId,
      });
    }
    return c.json(favorite, 201);
  })
  .openapi(removeFavoriteRoute, async (c) => {
    const { annictWorkId: rawId } = c.req.valid("param");
    const annictWorkId = Number(rawId);
    if (!Number.isSafeInteger(annictWorkId) || annictWorkId <= 0) {
      return c.json(
        { error: "Invalid annictWorkId", code: "invalid_annict_work_id" },
        400,
      );
    }

    const db = createDb(getBindings(c).DB);
    const repo = favoritesRepository(db, c.var.clerkUserId);
    await repo.removeFavorite(annictWorkId);
    return c.json({ success: true }, 200);
  });

export { favorites };
