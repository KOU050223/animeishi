import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  createTierListRoute,
  deleteTierListRoute,
  getMyTierListRoute,
  listMyTierListsRoute,
  shareTierListRoute,
  unshareTierListRoute,
  updateTierListRoute,
} from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  tierListsRepository,
  type TierListItem,
  type TierListWithItems,
} from "./repository";
import type { TierListKind } from "@api/db/schema";
import { feedRepository, type RecordActivityInput } from "../feed/repository";
import { worksRepository } from "../works/repository";
import { unknownWorkIds } from "../works/unknownWorkIds";
import { createDb } from "@api/db/client";
import { workImageUrl } from "@api/lib/catalog/workImage";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

async function validateItems(
  db: ReturnType<typeof createDb>,
  kind: TierListKind,
  parentAnnictWorkId: number | null,
  items: {
    annictWorkId?: number | undefined;
    annictCharacterId?: number | undefined;
  }[],
): Promise<{ error: string; code: string; ids: number[] } | null> {
  const worksRepo = worksRepository(db);
  if (kind === "character") {
    const characterIds = items
      .map((item) => item.annictCharacterId)
      .filter((id): id is number => id !== undefined);
    if (characterIds.length !== items.length) {
      return {
        error: "Only characters can be placed in a character tier list",
        code: "invalid_item_type",
        ids: [],
      };
    }
    if (
      parentAnnictWorkId === null ||
      !(await worksRepo.getAnnictWorkById(parentAnnictWorkId))
    ) {
      return {
        error: "Unknown work",
        code: "unknown_work",
        ids: [],
      };
    }
    if (characterIds.length > 0) {
      const castIds = await worksRepo.getAnnictWorkCastIds(parentAnnictWorkId);
      const outside = characterIds.filter((id) => !castIds.has(id));
      if (outside.length > 0) {
        return {
          error: "Characters not in this work's casts",
          code: "characters_not_in_work",
          ids: outside,
        };
      }
    }
    return null;
  }

  const workIds = items
    .map((item) => item.annictWorkId)
    .filter((id): id is number => id !== undefined);
  if (workIds.length !== items.length) {
    return {
      error: "Only works can be placed in a season/custom tier list",
      code: "invalid_item_type",
      ids: [],
    };
  }
  const missing = await unknownWorkIds(db, workIds);
  if (missing.length > 0) {
    return { error: "Unknown works", code: "unknown_works", ids: missing };
  }
  return null;
}

function withPositions(
  items: {
    annictWorkId?: number | undefined;
    annictCharacterId?: number | undefined;
    tierKey: string;
  }[],
) {
  const positionByTier = new Map<string, number>();
  return items.map((item) => {
    const next = positionByTier.get(item.tierKey) ?? 0;
    positionByTier.set(item.tierKey, next + 1);
    return {
      annictWorkId: item.annictWorkId ?? null,
      annictCharacterId: item.annictCharacterId ?? null,
      tierKey: item.tierKey,
      position: next,
    };
  });
}

function withHostedImageUrls(tierList: TierListWithItems, requestUrl: string) {
  return {
    ...tierList,
    items: tierList.items.map((item: TierListItem) =>
      item.kind === "work"
        ? {
            ...item,
            hostedImageUrl: workImageUrl(requestUrl, item.annictWorkId),
          }
        : item,
    ),
  };
}

function feedMeta(
  kind: TierListKind,
  subject: {
    season?: string | null | undefined;
    annictWorkId?: number | null | undefined;
  },
  title: string,
) {
  if (kind === "season") {
    return { kind, season: subject.season, title };
  }
  if (kind === "character") {
    return { kind, annictWorkId: subject.annictWorkId, title };
  }
  return { kind, title };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const tierListsRoute = app
  .openapi(listMyTierListsRoute, async (c) => {
    const { kind, season, annictWorkId } = c.req.valid("query");
    const db = createDb(getBindings(c).DB);
    const repo = tierListsRepository(db, c.var.clerkUserId);
    const data = await repo.getMyTierLists({ kind, season, annictWorkId });
    return c.json(data, 200);
  })
  .openapi(createTierListRoute, async (c) => {
    const input = c.req.valid("json");
    const db = createDb(getBindings(c).DB);

    const itemError = await validateItems(
      db,
      input.kind,
      input.kind === "character" ? input.annictWorkId : null,
      input.items,
    );
    if (itemError) {
      return c.json(
        {
          error: itemError.error,
          code: itemError.code,
          ...(itemError.ids.length > 0
            ? itemError.code === "unknown_works"
              ? { annictWorkIds: itemError.ids }
              : { annictCharacterIds: itemError.ids }
            : {}),
        },
        400,
      );
    }

    const target = {
      season: input.kind === "season" ? input.season : undefined,
      annictWorkId: input.kind === "character" ? input.annictWorkId : undefined,
    };
    const repo = tierListsRepository(db, c.var.clerkUserId);
    const { tierList: saved, created } = await repo.saveMyTierList({
      kind: input.kind,
      ...target,
      title: input.title,
      description:
        input.description === undefined ? undefined : input.description || null,
      tiersJson: JSON.stringify(input.tiers),
      isPublic: input.isPublic,
      items: withPositions(input.items),
    });
    // 非公開のティア表はタイトルごとフレンドの近況に載せない
    if (created && saved.isPublic) {
      const feedInput: RecordActivityInput = {
        type: "tier_list_created",
        meta: feedMeta(input.kind, target, input.title),
      };
      if (input.kind === "character") {
        feedInput.annictWorkId = input.annictWorkId;
      }
      await feedRepository(db, c.var.clerkUserId).recordActivity(feedInput);
    }
    return c.json(withHostedImageUrls(saved, c.req.url), 200);
  })
  .openapi(getMyTierListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = tierListsRepository(db, c.var.clerkUserId);
    const data = await repo.getMyTierList(id);
    if (!data)
      return c.json(
        { error: "Tier list not found", code: "tier_list_not_found" },
        404,
      );
    return c.json(withHostedImageUrls(data, c.req.url), 200);
  })
  .openapi(updateTierListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = tierListsRepository(db, c.var.clerkUserId);

    const existing = await repo.getMyTierList(id);
    if (!existing)
      return c.json(
        { error: "Tier list not found", code: "tier_list_not_found" },
        404,
      );

    const itemError = await validateItems(
      db,
      existing.kind,
      existing.kind === "character" ? existing.annictWorkId : null,
      input.items,
    );
    if (itemError) {
      return c.json(
        {
          error: itemError.error,
          code: itemError.code,
          ...(itemError.ids.length > 0
            ? itemError.code === "unknown_works"
              ? { annictWorkIds: itemError.ids }
              : { annictCharacterIds: itemError.ids }
            : {}),
        },
        400,
      );
    }

    const saved = await repo.updateMyTierList(id, {
      title: input.title,
      description:
        input.description === undefined ? undefined : input.description || null,
      tiersJson: JSON.stringify(input.tiers),
      isPublic: input.isPublic,
      items: withPositions(input.items),
    });
    if (!saved)
      return c.json(
        { error: "Tier list not found", code: "tier_list_not_found" },
        404,
      );
    return c.json(withHostedImageUrls(saved, c.req.url), 200);
  })
  .openapi(deleteTierListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = tierListsRepository(db, c.var.clerkUserId);
    const deleted = await repo.deleteMyTierList(id);
    if (!deleted)
      return c.json(
        { error: "Tier list not found", code: "tier_list_not_found" },
        404,
      );
    return c.json({ success: true }, 200);
  })
  .openapi(shareTierListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = tierListsRepository(db, c.var.clerkUserId);
    const result = await repo.shareMyTierList(id);
    if (!result)
      return c.json(
        { error: "Tier list not found", code: "tier_list_not_found" },
        404,
      );
    if (result.issuedNow) {
      const list = await repo.getMyTierList(id);
      const feedInput: RecordActivityInput = {
        type: "tier_list_shared",
        meta: feedMeta(list?.kind ?? "custom", list ?? {}, result.title),
      };
      if (list?.kind === "character" && list.annictWorkId !== null) {
        feedInput.annictWorkId = list.annictWorkId;
      }
      await feedRepository(db, c.var.clerkUserId).recordActivity(feedInput);
    }
    return c.json({ shareToken: result.shareToken }, 200);
  })
  .openapi(unshareTierListRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = tierListsRepository(db, c.var.clerkUserId);
    const found = await repo.unshareMyTierList(id);
    if (!found)
      return c.json(
        { error: "Tier list not found", code: "tier_list_not_found" },
        404,
      );
    return c.json({ success: true }, 200);
  });

export { tierListsRoute };
