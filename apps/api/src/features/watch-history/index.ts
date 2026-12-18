import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  encodeWatchHistoryCursor,
  parseWatchHistoryCursor,
  watchHistoryRepository,
} from "./repository";
import { feedRepository } from "../feed/repository";
import { worksRepository } from "../works/repository";
import { createDb } from "@api/db/client";
import {
  bulkWatchHistoryRoute,
  deleteWatchHistoryRoute,
  getWatchHistoryIndexRoute,
  getWatchHistoryProgressRoute,
  getWatchHistoryShareRoute,
  getWatchHistorySummaryRoute,
  listWatchHistoryItemsRoute,
  shareWatchHistoryRoute,
  unshareWatchHistoryRoute,
  upsertWatchHistoryRoute,
} from "./schema";
import {
  PAGE_LIMIT_DEFAULT,
  PAGE_LIMIT_MAX,
} from "@api/lib/catalog/workFilter";
import type { WatchHistory } from "@api/db/schema";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  AnnictApiError,
  fetchAnnictLibraryEntries,
  fetchAnnictSeasonWatchingProgress,
  fetchAnnictViewerStatusStates,
  fetchAnnictWorkByAnnictId,
  updateAnnictStatus,
} from "@api/lib/annict/client";
import { isPersistableState } from "@api/lib/annict/statusState";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { withAnnictRetry } from "@api/lib/annict/retry";
import { decideDanimeImport, mapWithConcurrency } from "@animeishi/danime-core";
import { BULK_ENTRY_CONCURRENCY } from "./bulkSubrequestBudget";
import { reportApiFailure } from "../../observability";
import type {
  AnnictWork,
  NewAnnictWork,
  NewWatchHistory,
} from "@api/db/schema";

function getBindings(c: Context): Omit<AuthEnv["Bindings"], "DB"> & {
  DB: D1Database;
} {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & {
    DB: D1Database;
  };
}

async function resolveWorkNodeId(
  worksRepo: ReturnType<typeof worksRepository>,
  token: string,
  annictWorkId: number,
): Promise<{
  nodeId: string;
  work: AnnictWork | undefined;
  resolvedWork: NewAnnictWork | null;
} | null> {
  const cached = await worksRepo.getAnnictWorkById(annictWorkId);
  if (cached?.nodeId) {
    return { nodeId: cached.nodeId, work: cached, resolvedWork: null };
  }
  const resolved = await fetchAnnictWorkByAnnictId(token, annictWorkId);
  if (!resolved) return null;
  return {
    nodeId: resolved.nodeId,
    work: cached,
    resolvedWork: {
      annictWorkId: resolved.annictWorkId,
      nodeId: resolved.nodeId,
      malAnimeId: resolved.malAnimeId,
      title: resolved.title,
      titleKana: resolved.titleKana,
      titleEn: resolved.titleEn,
      seasonName: resolved.seasonName,
      seasonYear: resolved.seasonYear,
      imageUrl: resolved.imageUrl,
      watchersCount: resolved.watchersCount ?? null,
      updatedAt: new Date(),
    },
  };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const watchHistory = app
  .openapi(getWatchHistoryIndexRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);

    const { entries, coverage } = await fetchAnnictLibraryEntries(
      c.var.annictToken,
    );

    const now = new Date();
    const works = new Map<number, NewAnnictWork>();
    const historyEntries: Pick<NewWatchHistory, "annictWorkId" | "state">[] =
      [];
    const clearedWorkIds: number[] = [];

    for (const e of entries) {
      works.set(e.annictWorkId, {
        annictWorkId: e.annictWorkId,
        nodeId: e.nodeId,
        malAnimeId: e.malAnimeId,
        title: e.title,
        titleKana: e.titleKana,
        titleEn: e.titleEn,
        seasonName: e.seasonName,
        seasonYear: e.seasonYear,
        imageUrl: e.imageUrl,
        watchersCount: e.watchersCount ?? null,
        updatedAt: now,
      });
      if (isPersistableState(e.state)) {
        historyEntries.push({ annictWorkId: e.annictWorkId, state: e.state });
      } else {
        clearedWorkIds.push(e.annictWorkId);
      }
    }

    const items = await repo.syncMyLibraryFromAnnictIndex(
      [...works.values()],
      historyEntries,
      coverage === "full",
      clearedWorkIds,
    );

    return c.json({ items }, 200);
  })
  .openapi(listWatchHistoryItemsRoute, async (c) => {
    const {
      cursor,
      limit: rawLimit,
      sort = "updatedAt",
      states: rawStates,
      decade: rawDecade,
      season,
      q,
    } = c.req.valid("query");
    const limit = Math.min(
      Number(rawLimit ?? PAGE_LIMIT_DEFAULT),
      PAGE_LIMIT_MAX,
    );
    const parsedCursor =
      cursor !== undefined ? parseWatchHistoryCursor(sort, cursor) : undefined;
    if (cursor !== undefined && parsedCursor === undefined) {
      return c.json(
        { error: "Invalid cursor format", code: "invalid_cursor" },
        400,
      );
    }

    const states = rawStates
      ? (rawStates.split(",").map((s) => s.trim()) as WatchHistory["state"][])
      : undefined;
    const decade =
      rawDecade === undefined
        ? undefined
        : rawDecade === "unknown"
          ? ("unknown" as const)
          : Number(rawDecade);

    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const { items, hasMore, totalCount, allCount } =
      await repo.listMyWatchHistoryPage({
        sort,
        cursor: parsedCursor,
        limit,
        states,
        decade,
        season,
        q,
      });
    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last ? encodeWatchHistoryCursor(sort, last) : null;

    return c.json(
      {
        items: items.map((row) => ({
          ...row,
          hostedImageUrl: workImageUrl(c.req.url, row.annictWorkId),
        })),
        nextCursor,
        totalCount,
        allCount,
      },
      200,
    );
  })
  .openapi(getWatchHistorySummaryRoute, async (c) => {
    const { year: rawYear, tzOffsetMinutes: rawTzOffset } =
      c.req.valid("query");
    const tzOffsetMinutes = rawTzOffset !== undefined ? Number(rawTzOffset) : 0;
    const year =
      rawYear !== undefined
        ? Number(rawYear)
        : new Date(Date.now() - tzOffsetMinutes * 60_000).getUTCFullYear();
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const summary = await repo.getMyWatchHistorySummary({
      year,
      tzOffsetMinutes,
    });
    return c.json(summary, 200);
  })
  .openapi(getWatchHistoryProgressRoute, async (c) => {
    const { season } = c.req.valid("query");
    const items = await fetchAnnictSeasonWatchingProgress(
      c.var.annictToken,
      season,
    );
    return c.json({ items }, 200);
  })
  .openapi(upsertWatchHistoryRoute, async (c) => {
    const annictWorkId = Number(c.req.valid("param").annictWorkId);
    if (!Number.isSafeInteger(annictWorkId) || annictWorkId <= 0) {
      return c.json(
        { error: "Invalid annictWorkId", code: "invalid_annict_work_id" },
        400,
      );
    }

    const data = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const worksRepo = worksRepository(db);
    const token = c.var.annictToken;

    const resolved = await resolveWorkNodeId(worksRepo, token, annictWorkId);
    if (!resolved) {
      return c.json({ error: "Work not found", code: "work_not_found" }, 404);
    }
    const { nodeId, resolvedWork } = resolved;
    let work = resolved.work;

    await updateAnnictStatus(token, nodeId, data.state);

    if (resolvedWork) {
      await worksRepo.upsertAnnictWork(resolvedWork);
      work = await worksRepo.getAnnictWorkById(annictWorkId);
    }

    if (!work) {
      return c.json({ error: "Work not found", code: "work_not_found" }, 404);
    }

    const { entry, changed } = await repo.upsertWatchHistory(annictWorkId, {
      state: data.state,
    });

    if (changed) {
      await feedRepository(db, c.var.clerkUserId).recordActivity({
        type: "watch_status",
        annictWorkId,
        meta: { state: data.state },
      });
    }

    return c.json(
      {
        ...entry,
        title: work.title,
        titleKana: work.titleKana,
        titleEn: work.titleEn,
        seasonName: work.seasonName,
        seasonYear: work.seasonYear,
        imageUrl: work.imageUrl,
        resolvedImageUrl: work.resolvedImageUrl,
        imageSource: work.imageSource,
        imageR2Key: work.imageR2Key,
        watchersCount: work.watchersCount,
        genres: work.genres ?? null,
        hostedImageUrl: workImageUrl(c.req.url, annictWorkId),
      },
      200,
    );
  })
  .openapi(bulkWatchHistoryRoute, async (c) => {
    const { entries } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const worksRepo = worksRepository(db);
    const token = c.var.annictToken;
    const now = new Date();
    const startedAt = Date.now();

    type BulkResult =
      | { annictWorkId: number; ok: true }
      | { annictWorkId: number; ok: false; error: string };

    const deduped = new Map<number, (typeof entries)[number]>();
    for (const e of entries) deduped.set(e.annictWorkId, e);

    let aborted = false;
    let retries = 0;
    const retried = { onRetry: () => retries++ };

    const currentStates = await fetchAnnictViewerStatusStates(
      token,
      [...deduped.keys()],
      undefined,
      retried,
    );

    const workResults = await mapWithConcurrency(
      [...deduped.values()],
      BULK_ENTRY_CONCURRENCY,
      async (entry): Promise<BulkResult> => {
        if (aborted) {
          return {
            annictWorkId: entry.annictWorkId,
            ok: false,
            error: "aborted",
          };
        }

        try {
          const action = decideDanimeImport(
            entry.state,
            currentStates.get(entry.annictWorkId) ?? null,
          );
          if (action === "protected_state") {
            return {
              annictWorkId: entry.annictWorkId,
              ok: false,
              error: "state_protected",
            };
          }
          if (action === "same_state") {
            return { annictWorkId: entry.annictWorkId, ok: true };
          }

          let nodeId: string | null = null;
          let resolvedWork: NewAnnictWork | null = null;
          const cached = await worksRepo.getAnnictWorkById(entry.annictWorkId);
          nodeId = cached?.nodeId ?? null;
          if (!nodeId) {
            const resolved = await withAnnictRetry(
              () => fetchAnnictWorkByAnnictId(token, entry.annictWorkId),
              retried,
            );
            if (!resolved) {
              return {
                annictWorkId: entry.annictWorkId,
                ok: false,
                error: "work_not_found",
              };
            }
            nodeId = resolved.nodeId;
            resolvedWork = {
              annictWorkId: resolved.annictWorkId,
              nodeId: resolved.nodeId,
              malAnimeId: resolved.malAnimeId,
              title: resolved.title,
              titleKana: resolved.titleKana,
              titleEn: resolved.titleEn,
              seasonName: resolved.seasonName,
              seasonYear: resolved.seasonYear,
              imageUrl: resolved.imageUrl,
              watchersCount: resolved.watchersCount ?? null,
              updatedAt: now,
            };
          }

          await withAnnictRetry(
            () => updateAnnictStatus(token, nodeId, entry.state),
            retried,
          );

          if (resolvedWork) {
            await worksRepo.upsertAnnictWork(resolvedWork);
          }
          await repo.upsertWatchHistory(entry.annictWorkId, {
            state: entry.state,
          });
          return { annictWorkId: entry.annictWorkId, ok: true };
        } catch (err) {
          if (err instanceof AnnictApiError) {
            if (err.status === 401) aborted = true;
            else reportApiFailure(err, c, 502);
            return {
              annictWorkId: entry.annictWorkId,
              ok: false,
              error:
                err.status === 401 ? "annict_token_invalid" : "annict_upstream",
            };
          }
          reportApiFailure(err, c, 500);
          console.error(
            JSON.stringify({
              level: "error",
              event: "watch_history_bulk_entry",
              annictWorkId: entry.annictWorkId,
              error: err instanceof Error ? err.message : String(err),
            }),
          );
          return {
            annictWorkId: entry.annictWorkId,
            ok: false,
            error: "internal_error",
          };
        }
      },
    );

    const byWorkId = new Map(workResults.map((r) => [r.annictWorkId, r]));
    const results = entries.map(
      (e) =>
        byWorkId.get(e.annictWorkId) ?? {
          annictWorkId: e.annictWorkId,
          ok: false as const,
          error: "internal_error",
        },
    );

    const elapsedMs = Date.now() - startedAt;
    console.log(
      JSON.stringify({
        level: "info",
        event: "watch_history_bulk",
        entries: entries.length,
        uniqueWorks: deduped.size,
        succeeded: workResults.filter((r) => r.ok).length,
        aborted,
        retries,
        elapsedMs,
      }),
    );
    return c.json({ results, aborted, elapsedMs }, 200);
  })
  .openapi(getWatchHistoryShareRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const shareToken = await repo.getMyWatchHistoryShareToken();
    return c.json({ shareToken }, 200);
  })
  .openapi(shareWatchHistoryRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const shareToken = await repo.shareMyWatchHistory();
    if (!shareToken)
      return c.json({ error: "User not found", code: "user_not_found" }, 404);
    return c.json({ shareToken }, 200);
  })
  .openapi(unshareWatchHistoryRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const found = await repo.unshareMyWatchHistory();
    if (!found)
      return c.json({ error: "User not found", code: "user_not_found" }, 404);
    return c.json({ success: true }, 200);
  })
  .openapi(deleteWatchHistoryRoute, async (c) => {
    const annictWorkId = Number(c.req.valid("param").annictWorkId);
    if (!Number.isSafeInteger(annictWorkId) || annictWorkId <= 0) {
      return c.json(
        { error: "Invalid annictWorkId", code: "invalid_annict_work_id" },
        400,
      );
    }

    const db = createDb(getBindings(c).DB);
    const repo = watchHistoryRepository(db, c.var.clerkUserId);
    const worksRepo = worksRepository(db);
    const token = c.var.annictToken;

    const resolved = await resolveWorkNodeId(worksRepo, token, annictWorkId);
    if (!resolved) {
      return c.json({ error: "Work not found", code: "work_not_found" }, 404);
    }

    await updateAnnictStatus(token, resolved.nodeId, "NO_STATE");

    if (resolved.resolvedWork) {
      await worksRepo.upsertAnnictWork(resolved.resolvedWork);
    }

    await repo.deleteWatchHistory(annictWorkId);
    return c.json({ success: true }, 200);
  });

export { watchHistory };
