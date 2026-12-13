import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  addWorkListItemRoute,
  createWorkListRoute,
  deleteWorkListRoute,
  getMyWorkListRoute,
  listMyWorkListsRoute,
  shareWorkListRoute,
  unshareWorkListRoute,
  updateWorkListRoute,
} from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import { workListsRepository, type WorkListWithItems } from "./repository";
import { unknownWorkIds } from "../works/unknownWorkIds";
import { createDb } from "@api/db/client";
import { workImageUrl } from "@api/lib/catalog/workImage";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const workListsRoute = app
  .openapi(listMyWorkListsRoute, async (c) => {
    const { contains } = c.req.valid("query");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const data = await repo.getMyWorkLists(contains);
    return c.json(data, 200);
  })
  .openapi(createWorkListRoute, async (c) => {
    const input = c.req.valid("json");
    const db = createDb(getBindings(c).DB);

    const missing = await unknownWorkIds(
      db,
      input.items.map((item) => item.annictWorkId),
    );
    if (missing.length > 0) {
      return c.json(
        {
          error: "Unknown works",
          code: "unknown_works",
          annictWorkIds: missing,
        },
        400,
      );
    }

    const repo = workListsRepository(db, c.var.clerkUserId);
    const result = await repo.saveMyWorkList({
      title: input.title,
      description: input.description?.trim() ? input.description : null,
      isPublic: input.isPublic,
      items: withPositions(input.items),
    });
    if (!result) throw new Error("作品リストの保存に失敗しました");

    return c.json(withHostedImageUrls(result.workList, c.req.url), 200);
  })
  .openapi(getMyWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const data = await repo.getMyWorkList(id);
    if (!data)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json(withHostedImageUrls(data, c.req.url), 200);
  })
  .openapi(updateWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const db = createDb(getBindings(c).DB);

    const missing = await unknownWorkIds(
      db,
      input.items.map((item) => item.annictWorkId),
    );
    if (missing.length > 0) {
      return c.json(
        {
          error: "Unknown works",
          code: "unknown_works",
          annictWorkIds: missing,
        },
        400,
      );
    }

    const repo = workListsRepository(db, c.var.clerkUserId);
    const result = await repo.saveMyWorkList({
      id,
      title: input.title,
      description: input.description?.trim() ? input.description : null,
      isPublic: input.isPublic,
      items: withPositions(input.items),
    });
    if (!result)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json(withHostedImageUrls(result.workList, c.req.url), 200);
  })
  .openapi(addWorkListItemRoute, async (c) => {
    const { id } = c.req.valid("param");
    const { annictWorkId } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);

    const missing = await unknownWorkIds(db, [annictWorkId]);
    if (missing.length > 0) {
      return c.json(
        {
          error: "Unknown works",
          code: "unknown_works",
          annictWorkIds: missing,
        },
        400,
      );
    }

    const repo = workListsRepository(db, c.var.clerkUserId);
    const result = await repo.addMyWorkListItem(id, annictWorkId);
    if (!result)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json(withHostedImageUrls(result.workList, c.req.url), 200);
  })
  .openapi(deleteWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const deleted = await repo.deleteMyWorkList(id);
    if (!deleted)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json({ success: true }, 200);
  })
  .openapi(shareWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const result = await repo.shareMyWorkList(id);
    if (!result)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json({ shareToken: result.shareToken }, 200);
  })
  .openapi(unshareWorkListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = workListsRepository(db, c.var.clerkUserId);
    const found = await repo.unshareMyWorkList(id);
    if (!found)
      return c.json(
        { error: "Work list not found", code: "work_list_not_found" },
        404,
      );
    return c.json({ success: true }, 200);
  });

function withPositions(items: { annictWorkId: number }[]) {
  return items.map((item, position) => ({ ...item, position }));
}

function withHostedImageUrls(workList: WorkListWithItems, requestUrl: string) {
  return {
    ...workList,
    items: workList.items.map((item) => ({
      ...item,
      hostedImageUrl: workImageUrl(requestUrl, item.annictWorkId),
    })),
  };
}

export { workListsRoute };
