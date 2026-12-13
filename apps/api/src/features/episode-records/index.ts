import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { episodeRecordsRepository } from "./repository";
import type { AnnictRecordLogEntry } from "./repository";
import { worksRepository } from "../works/repository";
import { createDb } from "@api/db/client";
import {
  getWorkEpisodesRoute,
  recordEpisodeRoute,
  unrecordEpisodeRoute,
} from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  AnnictApiError,
  createAnnictRecord,
  deleteAnnictRecord,
  fetchAnnictEpisodeByAnnictId,
  fetchAnnictViewerRecords,
  fetchAnnictWorkByAnnictId,
  fetchAnnictWorkEpisodes,
} from "@api/lib/annict/client";
import { annictRepository } from "../annict/repository";
import { withAnnictRetry } from "@api/lib/annict/retry";
import type { NewAnnictWork } from "@api/db/schema";

function getBindings(c: Context): Omit<AuthEnv["Bindings"], "DB"> & {
  DB: D1Database;
} {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & {
    DB: D1Database;
  };
}

export async function fetchMissingAnnictWorkRow(
  worksRepo: ReturnType<typeof worksRepository>,
  token: string,
  annictWorkId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<NewAnnictWork | null> {
  const cached = await worksRepo.getAnnictWorkById(annictWorkId);
  if (cached) return null;
  const resolved = await fetchAnnictWorkByAnnictId(
    token,
    annictWorkId,
    fetchImpl,
  );
  if (!resolved) return null;
  return {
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
  };
}

// Annict が「既に存在しない record」への deleteRecord に返すエラーか。
// RecordNotFound 系は GraphQL errors（HTTP 200 + errors 配列）として返る
// ため、AnnictApiError のメッセージを見て判定する。判定できない失敗は
// 「残っているかもしれない」側に倒して呼び出し側で失敗にする。
function isAnnictRecordNotFoundError(err: unknown): boolean {
  return (
    err instanceof AnnictApiError &&
    /couldn't find|not found/i.test(err.message)
  );
}

const episodeRecordsApp = createOpenApiApp<AuthVariables>();
episodeRecordsApp.use("*", requireAuth);
const episodeRecords = episodeRecordsApp
  .openapi(recordEpisodeRoute, async (c) => {
    const { annictEpisodeId } = c.req.valid("param");
    const token = c.var.annictToken;
    const db = createDb(getBindings(c).DB);
    const repo = episodeRecordsRepository(db, c.var.clerkUserId);
    const worksRepo = worksRepository(db);

    const episode = await fetchAnnictEpisodeByAnnictId(token, annictEpisodeId);
    if (!episode)
      return c.json(
        { error: "Episode not found", code: "episode_not_found" },
        404,
      );

    if (!episode.viewerDidTrack) {
      const pendingWork = await fetchMissingAnnictWorkRow(
        worksRepo,
        token,
        episode.annictWorkId,
      );

      // createRecord は新規 record を作る書き込みで冪等ではないため、
      // 429/5xx の自動リトライは二重記録になり得る。ここではリトライせず、
      // 失敗時はクライアントに再試行を委ねる。
      const record = await createAnnictRecord(token, episode.nodeId);

      if (pendingWork) await worksRepo.upsertAnnictWork(pendingWork);
      await repo.insertRecord({
        annictWorkId: episode.annictWorkId,
        annictEpisodeId,
        episodeNodeId: episode.nodeId,
        annictRecordId: record.annictRecordId,
        recordNodeId: record.recordNodeId,
        source: "animeishi",
        recordedAt: new Date(record.createdAt),
      });
      return c.json(
        {
          recorded: true,
          annictRecordId: record.annictRecordId,
          recordedAt: new Date(record.createdAt),
        },
        200,
      );
    }

    return c.json(
      { recorded: false, annictRecordId: null, recordedAt: null },
      200,
    );
  })
  .openapi(unrecordEpisodeRoute, async (c) => {
    const { annictEpisodeId } = c.req.valid("param");
    const token = c.var.annictToken;
    const db = createDb(getBindings(c).DB);
    const repo = episodeRecordsRepository(db, c.var.clerkUserId);

    const episode = await fetchAnnictEpisodeByAnnictId(token, annictEpisodeId);
    if (!episode)
      return c.json(
        { error: "Episode not found", code: "episode_not_found" },
        404,
      );

    let recordNodeIds: string[];
    if (episode.viewerRecordsCount > 0) {
      const { records, complete } = await fetchAnnictViewerRecords(token, {
        filter: (r) => r.annictEpisodeId === annictEpisodeId,
        expectedCount: episode.viewerRecordsCount,
      });
      if (!complete) {
        return c.json(
          {
            error: "Failed to fetch all Annict records",
            code: "annict_records_incomplete",
          },
          502,
        );
      }
      recordNodeIds = records.map((r) => r.recordNodeId);
    } else {
      recordNodeIds = [];
    }

    for (const recordNodeId of recordNodeIds) {
      try {
        await withAnnictRetry(() => deleteAnnictRecord(token, recordNodeId));
      } catch (err) {
        if (isAnnictRecordNotFoundError(err)) continue;
        throw err;
      }
    }

    await repo.deleteByEpisode(annictEpisodeId);
    return c.json({ success: true }, 200);
  });

const workEpisodesApp = createOpenApiApp<AuthVariables>();
const workEpisodes = workEpisodesApp.openapi(
  getWorkEpisodesRoute,
  async (c) => {
    const { annictWorkId } = c.req.valid("param");
    const token = c.var.annictToken;
    const db = createDb(getBindings(c).DB);
    const repo = episodeRecordsRepository(db, c.var.clerkUserId);
    const worksRepo = worksRepository(db);

    const episodes = await fetchAnnictWorkEpisodes(token, annictWorkId);
    if (!episodes)
      return c.json({ error: "Work not found", code: "work_not_found" }, 404);

    const expectedCount = episodes.reduce(
      (sum, e) => sum + e.viewerRecordsCount,
      0,
    );
    const hasSyncedRows = (await repo.listByWork(annictWorkId)).some(
      (r) => r.annictRecordId != null,
    );
    if (expectedCount > 0 || hasSyncedRows) {
      try {
        const { records, complete, viewerAnnictId } =
          await fetchAnnictViewerRecords(token, {
            filter: (r) => r.annictWorkId === annictWorkId,
            expectedCount,
          });

        const boundAnnictUserId = (
          await annictRepository(db, c.var.clerkUserId).getAnnictTokenRow()
        )?.annictUserId;
        const accountMismatch =
          boundAnnictUserId != null &&
          viewerAnnictId != null &&
          boundAnnictUserId !== viewerAnnictId;

        if (accountMismatch) {
          console.error(
            JSON.stringify({
              level: "warn",
              event: "episode_records_sync_skipped_account_mismatch",
              annictWorkId,
              boundAnnictUserId,
              viewerAnnictId,
            }),
          );
        } else {
          const pendingWork = await fetchMissingAnnictWorkRow(
            worksRepo,
            token,
            annictWorkId,
          );
          if (pendingWork) await worksRepo.upsertAnnictWork(pendingWork);
          await repo.syncAnnictRecords(
            annictWorkId,
            records.map((r): AnnictRecordLogEntry => ({
              annictRecordId: r.annictRecordId,
              recordNodeId: r.recordNodeId,
              annictEpisodeId: r.annictEpisodeId,
              recordedAt: new Date(r.createdAt),
            })),
            new Map(episodes.map((e) => [e.annictEpisodeId, e.nodeId])),
            complete,
          );
        }
      } catch (err) {
        console.error(
          JSON.stringify({
            level: "warn",
            event: "episode_records_sync_failed",
            annictWorkId,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    }

    const d1Rows = await repo.listByWork(annictWorkId);
    const lastRecordedByEpisode = new Map<number, Date>();
    for (const row of d1Rows) {
      const prev = lastRecordedByEpisode.get(row.annictEpisodeId);
      if (!prev || row.recordedAt > prev) {
        lastRecordedByEpisode.set(row.annictEpisodeId, row.recordedAt);
      }
    }

    return c.json(
      {
        episodes: episodes.map((e) => ({
          annictEpisodeId: e.annictEpisodeId,
          number: e.number,
          numberText: e.numberText,
          sortNumber: e.sortNumber,
          title: e.title,
          watched: e.viewerDidTrack,
          recordsCount: e.viewerRecordsCount,
          lastRecordedAt: lastRecordedByEpisode.get(e.annictEpisodeId) ?? null,
        })),
      },
      200,
    );
  },
);

export { episodeRecords, workEpisodes };
