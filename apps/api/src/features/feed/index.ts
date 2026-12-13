import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { feedRepository } from "./repository";
import { getFeedRoute, getWatchStoriesRoute } from "./schema";
import { createDb } from "@api/db/client";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { createOpenApiApp } from "@api/lib/openapi";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);

const STORY_WINDOW_MS = 24 * 60 * 60 * 1000;

const feed = app.openapi(getFeedRoute, async (c) => {
  const { cursor, limit: rawLimit } = c.req.valid("query");
  const limit = Math.min(Number(rawLimit ?? DEFAULT_LIMIT), MAX_LIMIT);
  const db = createDb(getBindings(c).DB);
  const repo = feedRepository(db, c.var.clerkUserId);

  const rows = await repo.getFriendsFeed({
    cursor: cursor !== undefined ? Number(cursor) : undefined,
    limit,
  });

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => ({
    id: row.id,
    type: row.type,
    createdAt: row.createdAt.toISOString(),
    actor: row.actor,
    work: row.work
      ? {
          ...row.work,
          hostedImageUrl: workImageUrl(c.req.url, row.work.annictWorkId),
        }
      : null,
    meta: row.meta ? (JSON.parse(row.meta) as Record<string, unknown>) : null,
  }));

  return c.json(
    {
      items,
      nextCursor: hasMore ? (items[items.length - 1]?.id ?? null) : null,
    },
    200,
  );
});

const stories = feed.openapi(getWatchStoriesRoute, async (c) => {
  const db = createDb(getBindings(c).DB);
  const repo = feedRepository(db, c.var.clerkUserId);
  const since = new Date(Date.now() - STORY_WINDOW_MS);

  const friends = await repo.getFriendsWatchStories({ since });

  return c.json(
    {
      friends: friends.map((friend) => ({
        actor: friend.actor,
        items: friend.items.map((item) => ({
          id: item.id,
          createdAt: item.createdAt.toISOString(),
          work: item.work
            ? {
                ...item.work,
                hostedImageUrl: workImageUrl(c.req.url, item.work.annictWorkId),
              }
            : null,
          meta: item.meta
            ? (JSON.parse(item.meta) as Record<string, unknown>)
            : null,
        })),
      })),
    },
    200,
  );
});

export { stories as feed };
