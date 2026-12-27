import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import {
  annictWorks,
  episodeRecords,
  favorites,
  watchHistory,
} from "@api/db/schema";
import type { WatchHistory } from "@api/db/schema";

export type UserWatchSummary = {
  watchedCount: number;
  watchingCount: number;
  wannaWatchCount: number;
  favoriteCount: number;
  favoriteTitles: string[];
  syncedAt: Date | null;
};

/** 視聴履歴と推しは公開範囲が別なので、更新日時も分けて返す */
type UserWatchStats = Omit<UserWatchSummary, "syncedAt"> & {
  watchSyncedAt: Date | null;
  favoriteSyncedAt: Date | null;
};

const FAVORITE_TITLES_MAX = 3;

export async function findUserWatchSummary(
  db: DrizzleDb,
  userId: string,
): Promise<UserWatchStats> {
  // updated_at / created_at は unix 秒（drizzle timestamp mode）。max() を
  // 通した値は Date 変換されず生の秒値で返るため、受け取ってから変換する。
  const [stateRows, favoriteAggregate, favoriteTitleRows] = await db.batch([
    db
      .select({
        state: watchHistory.state,
        count: sql<number>`count(*)`,
        latest: sql<number | null>`max(${watchHistory.updatedAt})`,
      })
      .from(watchHistory)
      .where(eq(watchHistory.userId, userId))
      .groupBy(watchHistory.state),
    db
      .select({
        count: sql<number>`count(*)`,
        latest: sql<number | null>`max(${favorites.createdAt})`,
      })
      .from(favorites)
      .where(eq(favorites.userId, userId)),
    db
      .select({ title: annictWorks.title })
      .from(favorites)
      .innerJoin(
        annictWorks,
        eq(favorites.annictWorkId, annictWorks.annictWorkId),
      )
      .where(eq(favorites.userId, userId))
      .orderBy(desc(favorites.createdAt), desc(favorites.id))
      .limit(FAVORITE_TITLES_MAX),
  ]);

  const countOf = (state: WatchHistory["state"]) =>
    stateRows.find((r) => r.state === state)?.count ?? 0;

  const watchSyncedAtSec = Math.max(0, ...stateRows.map((r) => r.latest ?? 0));
  const favoriteSyncedAtSec = favoriteAggregate[0]?.latest ?? 0;
  const toDate = (sec: number) => (sec > 0 ? new Date(sec * 1000) : null);

  return {
    watchedCount: countOf("WATCHED"),
    watchingCount: countOf("WATCHING"),
    wannaWatchCount: countOf("WANNA_WATCH"),
    favoriteCount: favoriteAggregate[0]?.count ?? 0,
    favoriteTitles: favoriteTitleRows.map((r) => r.title),
    watchSyncedAt: toDate(watchSyncedAtSec),
    favoriteSyncedAt: toDate(favoriteSyncedAtSec),
  };
}

export type NowWatching = {
  annictWorkId: number;
  annictEpisodeId: number;
  title: string;
  titleEn: string | null;
  seasonName: string | null;
  seasonYear: number | null;
  recordedAt: Date;
};

const NOW_WATCHING_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function findNowWatching(
  db: DrizzleDb,
  userId: string,
): Promise<NowWatching | null> {
  const since = new Date(Date.now() - NOW_WATCHING_WINDOW_MS);
  const rows = await db
    .select({
      annictWorkId: episodeRecords.annictWorkId,
      annictEpisodeId: episodeRecords.annictEpisodeId,
      title: annictWorks.title,
      titleEn: annictWorks.titleEn,
      seasonName: annictWorks.seasonName,
      seasonYear: annictWorks.seasonYear,
      recordedAt: episodeRecords.recordedAt,
    })
    .from(episodeRecords)
    .innerJoin(
      annictWorks,
      eq(episodeRecords.annictWorkId, annictWorks.annictWorkId),
    )
    .where(
      and(
        eq(episodeRecords.userId, userId),
        gt(episodeRecords.recordedAt, since),
      ),
    )
    .orderBy(desc(episodeRecords.recordedAt), desc(episodeRecords.id))
    .limit(1);
  return rows[0] ?? null;
}
