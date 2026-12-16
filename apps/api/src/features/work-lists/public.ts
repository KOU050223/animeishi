import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  getPublicWorkListRoute,
  likeWorkListRoute,
  listPublicWorkListsRoute,
  reportWorkListRoute,
  unlikeWorkListRoute,
} from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  workListsRepository,
  fetchWorkListTopWorks,
  OwnWorkListError,
  PUBLIC_LIST_THUMBNAILS,
} from "./repository";
import type { PublicWorkListSort } from "./repository";
import { usersRepository, ReportRateLimitError } from "../users/repository";
import { createDb } from "@api/db/client";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { notifyUserReport } from "@api/observability";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const publicWorkListsRoute = app
  .openapi(listPublicWorkListsRoute, async (c) => {
    const { sort: rawSort, cursor, limit: rawLimit } = c.req.valid("query");
    const sort: PublicWorkListSort = rawSort ?? "likes";
    const limit = Math.min(Number(rawLimit ?? DEFAULT_LIMIT), MAX_LIMIT);

    const parsedCursor = parseCursor(cursor, sort);
    if (cursor !== undefined && parsedCursor === undefined) {
      return c.json(
        { error: "Invalid cursor format", code: "invalid_cursor" },
        400,
      );
    }

    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const [rows, totalCount] = await Promise.all([
      repo.getPublicWorkLists({
        sort,
        cursor: parsedCursor,
        limit,
      }),
      repo.countPublicWorkLists(),
    ]);

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    const thumbs = await fetchWorkListTopWorks(
      db,
      items.map((row) => row.id),
      PUBLIC_LIST_THUMBNAILS,
    );
    const last = items[items.length - 1];

    return c.json(
      {
        items: items.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          thumbnails: (thumbs.get(row.id) ?? []).map((thumb) => ({
            annictWorkId: thumb.annictWorkId,
            title: thumb.title,
            hostedImageUrl: workImageUrl(c.req.url, thumb.annictWorkId),
          })),
        })),
        nextCursor: hasMore && last ? encodeCursor(last, sort) : null,
        totalCount,
      },
      200,
    );
  })
  .openapi(getPublicWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const detail = await repo.getPublicWorkList(id);
    if (!detail)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json(
      {
        ...detail,
        createdAt: detail.createdAt.toISOString(),
        items: detail.items.map((item) => ({
          ...item,
          hostedImageUrl: workImageUrl(c.req.url, item.annictWorkId),
        })),
      },
      200,
    );
  })
  .openapi(likeWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    try {
      const result = await repo.likeWorkList(id);
      if (!result)
        return c.json(
          { error: "Work list not found", code: "work_list_not_found" },
          404,
        );
      return c.json({ likeCount: result.likeCount, likedByMe: true }, 200);
    } catch (e) {
      if (e instanceof OwnWorkListError) {
        return c.json(
          {
            error: "Cannot like your own work list",
            code: "cannot_like_own_work_list",
          },
          400,
        );
      }
      throw e;
    }
  })
  .openapi(unlikeWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const result = await repo.unlikeWorkList(id);
    if (!result)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json({ likeCount: result.likeCount, likedByMe: false }, 200);
  })
  .openapi(reportWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const { reason } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);

    const list = await repo.findPublicWorkList(id);
    if (!list)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    if (list.userId === c.var.clerkUserId) {
      return c.json(
        {
          error: "Cannot report your own work list",
          code: "cannot_report_own_work_list",
        },
        400,
      );
    }

    const usersRepo = usersRepository(db, c.var.clerkUserId);
    try {
      await usersRepo.createReport(list.userId, reason, {
        kind: "work_list",
        id,
      });
    } catch (e) {
      if (e instanceof ReportRateLimitError) {
        c.header("Retry-After", String(e.retryAfterSeconds));
        return c.json(
          { error: "Report rate limit reached", code: e.kind },
          429,
        );
      }
      throw e;
    }

    notifyUserReport(c, {
      reporterId: c.var.clerkUserId,
      reportedUserId: list.userId,
      reason,
      workListId: id,
    });
    return c.json({ success: true }, 201);
  });

function parseCursor(
  cursor: string | undefined,
  sort: PublicWorkListSort,
): { id: number; likeCount?: number } | undefined {
  if (cursor === undefined) return undefined;
  if (sort === "new") {
    return /^\d+$/.test(cursor) ? { id: Number(cursor) } : undefined;
  }
  const match = /^(\d+)_(\d+)$/.exec(cursor);
  return match
    ? { likeCount: Number(match[1]), id: Number(match[2]) }
    : undefined;
}

function encodeCursor(
  last: { id: number; likeCount: number },
  sort: PublicWorkListSort,
): string {
  return sort === "likes" ? `${last.likeCount}_${last.id}` : `${last.id}`;
}

export { publicWorkListsRoute };
