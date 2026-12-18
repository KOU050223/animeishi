import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@api/db/client";
import { watchHistory, annictWorks, users } from "@api/db/schema";
import type {
  AnnictWork,
  WatchHistory,
  NewWatchHistory,
  NewAnnictWork,
} from "@api/db/schema";
import type { AnnictWorkMeta } from "../works/repository";
import { isUnchangedCachedWork, worksRepository } from "../works/repository";
import {
  buildSeasonYearCursorCondition,
  buildTimestampCursorCondition,
  buildWatchersCountCursorCondition,
  buildWorkSearchCondition,
  encodeSeasonYearCursor,
  encodeTimestampCursor,
  encodeWatchersCountCursor,
  parseSeasonYearCursor,
  parseTimestampCursor,
  parseWatchersCountCursor,
  seasonHasYearExpr,
  seasonRankExpr,
  seasonYearCoalesceExpr,
  watchersCoalesceExpr,
  watchersHasValueExpr,
  type SeasonYearCursor,
  type TimestampCursor,
  type WatchersCountCursor,
} from "@api/lib/catalog/workFilter";
import type { WatchHistorySortKey } from "./schema";

export type WatchHistoryWithWork = WatchHistory &
  AnnictWorkMeta & {
    genres: string[] | null;
  };

export type WatchHistoryIndexEntry = {
  annictWorkId: number;
  state: WatchHistory["state"];
};

export type WatchHistoryPageCursor =
  | { sort: "updatedAt"; value: TimestampCursor }
  | { sort: "seasonYear"; value: SeasonYearCursor }
  | { sort: "watchersCount"; value: WatchersCountCursor };

export function parseWatchHistoryCursor(
  sort: WatchHistorySortKey,
  raw: string,
): WatchHistoryPageCursor | undefined {
  if (sort === "updatedAt") {
    const parsed = parseTimestampCursor(raw);
    return parsed ? { sort, value: parsed } : undefined;
  }
  if (sort === "seasonYear") {
    const parsed = parseSeasonYearCursor(raw);
    return parsed ? { sort, value: parsed } : undefined;
  }
  const parsed = parseWatchersCountCursor(raw);
  return parsed ? { sort, value: parsed } : undefined;
}

export function encodeWatchHistoryCursor(
  sort: WatchHistorySortKey,
  row: WatchHistoryWithWork,
): string {
  if (sort === "updatedAt") {
    return encodeTimestampCursor(row.updatedAt, row.id);
  }
  if (sort === "seasonYear") {
    return encodeSeasonYearCursor(row.seasonYear, row.seasonName, row.id);
  }
  return encodeWatchersCountCursor(row.watchersCount, row.id);
}

export interface WatchHistorySummaryData {
  totalCount: number;
  statusCounts: Record<WatchHistory["state"], number>;
  completionRate: number | null;
  topGenres: {
    genre: string;
    count: number;
    percent: number;
    barPercent: number;
  }[];
  decades: (number | "unknown")[];
  currentYear: number;
  yearlyTotal: number;
  monthlyCounts: number[];
}

// 1 行あたりのバインド変数 = カラム数。D1 上限 100 を下回るよう余裕を持たせる。
// watch_history の insert は 4 カラム。
const WATCH_INSERT_CHUNK = 20; // 20 * 4 = 80 変数 < 100
// inArray / getAnnictWorksByIds は id 1 件につきバインド変数 1 個。
const ID_CHUNK = 90;
const WRITE_BATCH = 50;

function isNonEmpty<T>(items: T[]): items is [T, ...T[]] {
  return items.length > 0;
}

export function watchHistoryRepository(db: DrizzleDb, currentUserId: string) {
  const runBatch = async (queries: BatchItem<"sqlite">[]) => {
    if (isNonEmpty(queries)) await db.batch(queries);
  };

  const listMyWatchHistory = (): Promise<WatchHistoryWithWork[]> =>
    db
      .select({
        id: watchHistory.id,
        userId: watchHistory.userId,
        annictWorkId: watchHistory.annictWorkId,
        state: watchHistory.state,
        updatedAt: watchHistory.updatedAt,
        title: annictWorks.title,
        titleKana: annictWorks.titleKana,
        titleEn: annictWorks.titleEn,
        seasonName: annictWorks.seasonName,
        seasonYear: annictWorks.seasonYear,
        imageUrl: annictWorks.imageUrl,
        resolvedImageUrl: annictWorks.resolvedImageUrl,
        imageSource: annictWorks.imageSource,
        imageR2Key: annictWorks.imageR2Key,
        watchersCount: annictWorks.watchersCount,
        genres: annictWorks.genres,
      })
      .from(watchHistory)
      .innerJoin(
        annictWorks,
        eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
      )
      .where(eq(watchHistory.userId, currentUserId))
      .orderBy(desc(watchHistory.updatedAt), desc(watchHistory.id));

  const listMyWatchHistoryIndex = (): Promise<WatchHistoryIndexEntry[]> =>
    db
      .select({
        annictWorkId: watchHistory.annictWorkId,
        state: watchHistory.state,
      })
      .from(watchHistory)
      .where(eq(watchHistory.userId, currentUserId))
      .orderBy(desc(watchHistory.updatedAt), desc(watchHistory.id));

  const syncAnnictLibrary = async (
    works: NewAnnictWork[],
    entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
    complete = true,
    clearedIds: number[] = [],
  ): Promise<void> => {
    const worksRepo = worksRepository(db);

    const workRows = [
      ...new Map(
        works
          .filter(
            (w): w is NewAnnictWork & { annictWorkId: number } =>
              w.annictWorkId != null,
          )
          .map((w) => [w.annictWorkId, w]),
      ).values(),
    ];

    const cached: AnnictWork[] = [];
    for (let i = 0; i < workRows.length; i += ID_CHUNK) {
      cached.push(
        ...(await worksRepo.getAnnictWorksByIds(
          workRows.slice(i, i + ID_CHUNK).map((w) => w.annictWorkId),
        )),
      );
    }
    const cachedById = new Map(cached.map((w) => [w.annictWorkId, w]));
    await worksRepo.upsertAnnictWorks(
      workRows.filter(
        (w) => !isUnchangedCachedWork(w, cachedById.get(w.annictWorkId)),
      ),
    );

    await applyWatchHistoryDiff(entries, complete, clearedIds);
  };

  const applyWatchHistoryDiff = async (
    entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
    deleteMissing = true,
    clearedIds: number[] = [],
  ): Promise<void> => {
    const now = new Date();

    const existing = await db
      .select({
        annictWorkId: watchHistory.annictWorkId,
        state: watchHistory.state,
      })
      .from(watchHistory)
      .where(eq(watchHistory.userId, currentUserId));
    const existingState = new Map(
      existing.map((r) => [r.annictWorkId, r.state]),
    );

    const nextState = new Map<number, NewWatchHistory["state"]>();
    for (const e of entries) nextState.set(e.annictWorkId, e.state);

    const toInsert: Pick<NewWatchHistory, "annictWorkId" | "state">[] = [];
    const toUpdate: Pick<NewWatchHistory, "annictWorkId" | "state">[] = [];
    const toDeleteIds: number[] = [];
    for (const [annictWorkId, state] of nextState) {
      const prev = existingState.get(annictWorkId);
      if (prev === undefined) toInsert.push({ annictWorkId, state });
      else if (prev !== state) toUpdate.push({ annictWorkId, state });
    }
    if (deleteMissing) {
      for (const annictWorkId of existingState.keys()) {
        if (!nextState.has(annictWorkId)) toDeleteIds.push(annictWorkId);
      }
    } else {
      for (const annictWorkId of clearedIds) {
        if (existingState.has(annictWorkId) && !nextState.has(annictWorkId)) {
          toDeleteIds.push(annictWorkId);
        }
      }
    }

    const queries: BatchItem<"sqlite">[] = [];
    for (let i = 0; i < toDeleteIds.length; i += ID_CHUNK) {
      queries.push(
        db
          .delete(watchHistory)
          .where(
            and(
              eq(watchHistory.userId, currentUserId),
              inArray(
                watchHistory.annictWorkId,
                toDeleteIds.slice(i, i + ID_CHUNK),
              ),
            ),
          ),
      );
    }
    for (const u of toUpdate) {
      queries.push(
        db
          .update(watchHistory)
          .set({ state: u.state, updatedAt: now })
          .where(
            and(
              eq(watchHistory.userId, currentUserId),
              eq(watchHistory.annictWorkId, u.annictWorkId),
            ),
          ),
      );
    }
    for (let i = 0; i < toInsert.length; i += WATCH_INSERT_CHUNK) {
      queries.push(
        db
          .insert(watchHistory)
          .values(
            toInsert.slice(i, i + WATCH_INSERT_CHUNK).map((e) => ({
              userId: currentUserId,
              annictWorkId: e.annictWorkId,
              state: e.state,
              updatedAt: now,
            })),
          )
          .onConflictDoUpdate({
            target: [watchHistory.userId, watchHistory.annictWorkId],
            set: {
              state: sql`excluded.state`,
              updatedAt: sql`excluded.updated_at`,
            },
            setWhere: sql`${watchHistory.state} is not excluded.state`,
          }),
      );
    }
    for (let i = 0; i < queries.length; i += WRITE_BATCH) {
      await runBatch(queries.slice(i, i + WRITE_BATCH));
    }
  };

  return {
    async getMyWatchHistory(): Promise<WatchHistoryWithWork[]> {
      return listMyWatchHistory();
    },

    async getMyWatchHistoryIndex(): Promise<WatchHistoryIndexEntry[]> {
      return listMyWatchHistoryIndex();
    },

    async listMyWatchHistoryPage(opts: {
      sort: WatchHistorySortKey;
      cursor?: WatchHistoryPageCursor | undefined;
      limit: number;
      states?: readonly WatchHistory["state"][] | undefined;
      decade?: number | "unknown" | undefined;
      season?: string | undefined;
      q?: string | undefined;
    }): Promise<{
      items: WatchHistoryWithWork[];
      hasMore: boolean;
      totalCount: number;
      allCount: number;
    }> {
      const filterConditions: SQL[] = [eq(watchHistory.userId, currentUserId)];
      if (opts.states && opts.states.length > 0) {
        filterConditions.push(inArray(watchHistory.state, [...opts.states]));
      }
      if (opts.decade === "unknown") {
        filterConditions.push(isNull(annictWorks.seasonYear));
      } else if (typeof opts.decade === "number") {
        filterConditions.push(
          and(
            gte(annictWorks.seasonYear, opts.decade),
            lt(annictWorks.seasonYear, opts.decade + 10),
          )!,
        );
      }
      if (opts.season) {
        if (opts.season.endsWith("-autumn")) {
          const fallVariant = opts.season.replace(/-autumn$/, "-fall");
          filterConditions.push(
            inArray(annictWorks.seasonName, [opts.season, fallVariant]),
          );
        } else {
          filterConditions.push(eq(annictWorks.seasonName, opts.season));
        }
      }
      const searchCond = buildWorkSearchCondition(opts.q);
      if (searchCond) filterConditions.push(searchCond);

      let cursorCondition: SQL | undefined;
      if (opts.cursor) {
        if (opts.cursor.sort === "updatedAt") {
          cursorCondition = buildTimestampCursorCondition(
            watchHistory.updatedAt,
            watchHistory.id,
            opts.cursor.value,
          );
        } else if (opts.cursor.sort === "seasonYear") {
          cursorCondition = buildSeasonYearCursorCondition(
            watchHistory.id,
            opts.cursor.value,
          );
        } else {
          cursorCondition = buildWatchersCountCursorCondition(
            watchHistory.id,
            opts.cursor.value,
          );
        }
      }

      const orderByClauses =
        opts.sort === "updatedAt"
          ? [desc(watchHistory.updatedAt), desc(watchHistory.id)]
          : opts.sort === "seasonYear"
            ? [
                desc(seasonHasYearExpr),
                desc(seasonYearCoalesceExpr),
                desc(seasonRankExpr),
                desc(watchHistory.id),
              ]
            : [
                desc(watchersHasValueExpr),
                desc(watchersCoalesceExpr),
                desc(watchHistory.id),
              ];

      const [rows, filteredCountRows, allCountRows] = await db.batch([
        db
          .select({
            id: watchHistory.id,
            userId: watchHistory.userId,
            annictWorkId: watchHistory.annictWorkId,
            state: watchHistory.state,
            updatedAt: watchHistory.updatedAt,
            title: annictWorks.title,
            titleKana: annictWorks.titleKana,
            titleEn: annictWorks.titleEn,
            seasonName: annictWorks.seasonName,
            seasonYear: annictWorks.seasonYear,
            imageUrl: annictWorks.imageUrl,
            resolvedImageUrl: annictWorks.resolvedImageUrl,
            imageSource: annictWorks.imageSource,
            imageR2Key: annictWorks.imageR2Key,
            watchersCount: annictWorks.watchersCount,
            genres: annictWorks.genres,
          })
          .from(watchHistory)
          .innerJoin(
            annictWorks,
            eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
          )
          .where(
            cursorCondition
              ? and(...filterConditions, cursorCondition)
              : and(...filterConditions),
          )
          .orderBy(...orderByClauses)
          .limit(opts.limit + 1),
        db
          .select({ total: count() })
          .from(watchHistory)
          .innerJoin(
            annictWorks,
            eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
          )
          .where(and(...filterConditions)),
        db
          .select({ total: count() })
          .from(watchHistory)
          .where(eq(watchHistory.userId, currentUserId)),
      ]);

      return {
        items: rows.slice(0, opts.limit),
        hasMore: rows.length > opts.limit,
        totalCount: filteredCountRows[0]?.total ?? 0,
        allCount: allCountRows[0]?.total ?? 0,
      };
    },

    async getMyWatchHistorySummary(opts: {
      year: number;
      tzOffsetMinutes: number;
    }): Promise<WatchHistorySummaryData> {
      const rows = await db
        .select({
          state: watchHistory.state,
          updatedAt: watchHistory.updatedAt,
          seasonYear: annictWorks.seasonYear,
          genres: annictWorks.genres,
        })
        .from(watchHistory)
        .innerJoin(
          annictWorks,
          eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
        )
        .where(eq(watchHistory.userId, currentUserId));

      const statusCounts: Record<WatchHistory["state"], number> = {
        WATCHING: 0,
        WATCHED: 0,
        WANNA_WATCH: 0,
        ON_HOLD: 0,
        STOP_WATCHING: 0,
      };
      const genreCounts = new Map<string, number>();
      let genreWorkTotal = 0;
      const decadeSet = new Set<number>();
      let hasUnknownDecade = false;
      const monthlyCounts = Array.from({ length: 12 }, () => 0);
      let yearlyTotal = 0;
      const offsetMs = opts.tzOffsetMinutes * 60_000;

      for (const row of rows) {
        statusCounts[row.state] += 1;

        if (row.seasonYear == null) {
          hasUnknownDecade = true;
        } else {
          decadeSet.add(Math.floor(row.seasonYear / 10) * 10);
        }

        if (
          row.state !== "WANNA_WATCH" &&
          row.genres &&
          row.genres.length > 0
        ) {
          genreWorkTotal += 1;
          const seenInWork = new Set<string>();
          for (const rawGenre of row.genres) {
            const genre = rawGenre.trim();
            if (!genre || seenInWork.has(genre)) continue;
            seenInWork.add(genre);
            genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
          }
        }

        if (row.state !== "WANNA_WATCH") {
          const localDate = new Date(row.updatedAt.getTime() - offsetMs);
          if (localDate.getUTCFullYear() === opts.year) {
            const monthIndex = localDate.getUTCMonth();
            if (monthIndex >= 0 && monthIndex < 12) {
              monthlyCounts[monthIndex] = (monthlyCounts[monthIndex] ?? 0) + 1;
              yearlyTotal += 1;
            }
          }
        }
      }

      const startedCount =
        statusCounts.WATCHED +
        statusCounts.WATCHING +
        statusCounts.ON_HOLD +
        statusCounts.STOP_WATCHING;
      const completionRate =
        startedCount > 0
          ? Math.round((statusCounts.WATCHED / startedCount) * 100)
          : null;

      const sortedGenres = [...genreCounts.entries()]
        .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"))
        .slice(0, 4);
      const maxGenreCount = sortedGenres[0]?.[1] ?? 0;

      const topGenres = sortedGenres.map(([genre, genreCount]) => ({
        genre,
        count: genreCount,
        percent:
          genreWorkTotal > 0
            ? Math.round((genreCount / genreWorkTotal) * 100)
            : 0,
        barPercent:
          maxGenreCount > 0
            ? Math.round((genreCount / maxGenreCount) * 100)
            : 0,
      }));

      const sortedDecades: (number | "unknown")[] = [...decadeSet].toSorted(
        (a, b) => b - a,
      );
      if (hasUnknownDecade) sortedDecades.push("unknown");

      return {
        totalCount: rows.length,
        statusCounts,
        completionRate,
        topGenres,
        decades: sortedDecades,
        currentYear: opts.year,
        yearlyTotal,
        monthlyCounts,
      };
    },

    async upsertWatchHistory(
      annictWorkId: number,
      data: Pick<NewWatchHistory, "state">,
    ): Promise<{ entry: WatchHistory; changed: boolean }> {
      const now = new Date();
      const updated = await db
        .update(watchHistory)
        .set({ ...data, updatedAt: now })
        .where(
          and(
            eq(watchHistory.userId, currentUserId),
            eq(watchHistory.annictWorkId, annictWorkId),
            ne(watchHistory.state, data.state),
          ),
        );
      let changed = updated.meta.changes === 1;
      if (!changed) {
        const inserted = await db
          .insert(watchHistory)
          .values({
            userId: currentUserId,
            annictWorkId,
            ...data,
            updatedAt: now,
          })
          .onConflictDoNothing();
        changed = inserted.meta.changes === 1;
      }
      const entry = await db.query.watchHistory.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.annictWorkId, annictWorkId)),
      });
      if (!entry) throw new Error("視聴履歴の更新に失敗しました");
      return { entry, changed };
    },

    async replaceMyWatchHistory(
      entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
    ): Promise<void> {
      await applyWatchHistoryDiff(entries);
    },

    async syncMyLibraryFromAnnict(
      works: NewAnnictWork[],
      entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
      complete = true,
      clearedIds: number[] = [],
    ): Promise<WatchHistoryWithWork[]> {
      await syncAnnictLibrary(works, entries, complete, clearedIds);
      return listMyWatchHistory();
    },

    async syncMyLibraryFromAnnictIndex(
      works: NewAnnictWork[],
      entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
      complete = true,
      clearedIds: number[] = [],
    ): Promise<WatchHistoryIndexEntry[]> {
      await syncAnnictLibrary(works, entries, complete, clearedIds);
      return listMyWatchHistoryIndex();
    },

    async deleteWatchHistory(annictWorkId: number): Promise<void> {
      await db
        .delete(watchHistory)
        .where(
          and(
            eq(watchHistory.userId, currentUserId),
            eq(watchHistory.annictWorkId, annictWorkId),
          ),
        );
    },

    async getMyWatchHistoryShareToken(): Promise<string | null> {
      const row = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { watchHistoryShareToken: true },
      });
      return row?.watchHistoryShareToken ?? null;
    },

    async shareMyWatchHistory(): Promise<string | undefined> {
      const user = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { id: true, watchHistoryShareToken: true },
      });
      if (!user) return undefined;
      if (user.watchHistoryShareToken) return user.watchHistoryShareToken;

      await db
        .update(users)
        .set({ watchHistoryShareToken: crypto.randomUUID() })
        .where(
          and(eq(users.id, user.id), isNull(users.watchHistoryShareToken)),
        );
      const updated = await db.query.users.findFirst({
        where: eq(users.id, user.id),
        columns: { watchHistoryShareToken: true },
      });
      return updated?.watchHistoryShareToken ?? undefined;
    },

    async unshareMyWatchHistory(): Promise<boolean> {
      const user = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { id: true },
      });
      if (!user) return false;
      await db
        .update(users)
        .set({ watchHistoryShareToken: null })
        .where(eq(users.id, user.id));
      return true;
    },
  };
}
