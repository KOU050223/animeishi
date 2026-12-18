import { and, asc, count, desc, eq, type SQL } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { favorites, annictWorks } from "@api/db/schema";
import type { Favorite } from "@api/db/schema";
import type { AnnictWorkMeta } from "../works/repository";
import {
  buildSeasonYearCursorCondition,
  buildTimestampCursorCondition,
  buildTitleCursorCondition,
  buildWatchersCountCursorCondition,
  buildWorkSearchCondition,
  encodeSeasonYearCursor,
  encodeTimestampCursor,
  encodeTitleCursor,
  encodeWatchersCountCursor,
  parseSeasonYearCursor,
  parseTimestampCursor,
  parseTitleCursor,
  parseWatchersCountCursor,
  seasonHasYearExpr,
  seasonRankExpr,
  seasonYearCoalesceExpr,
  watchersCoalesceExpr,
  watchersHasValueExpr,
  type SeasonYearCursor,
  type TimestampCursor,
  type TitleCursor,
  type WatchersCountCursor,
} from "@api/lib/catalog/workFilter";
import type { FavoritesSortKey } from "./schema";

export type FavoriteWithWork = Favorite & AnnictWorkMeta;

export type FavoritePageCursor =
  | { sort: "addedAt"; value: TimestampCursor }
  | { sort: "title"; value: TitleCursor }
  | { sort: "seasonYear"; value: SeasonYearCursor }
  | { sort: "watchersCount"; value: WatchersCountCursor };

export function parseFavoriteCursor(
  sort: FavoritesSortKey,
  raw: string,
): FavoritePageCursor | undefined {
  if (sort === "addedAt") {
    const parsed = parseTimestampCursor(raw);
    return parsed ? { sort, value: parsed } : undefined;
  }
  if (sort === "title") {
    const parsed = parseTitleCursor(raw);
    return parsed ? { sort, value: parsed } : undefined;
  }
  if (sort === "seasonYear") {
    const parsed = parseSeasonYearCursor(raw);
    return parsed ? { sort, value: parsed } : undefined;
  }
  const parsed = parseWatchersCountCursor(raw);
  return parsed ? { sort, value: parsed } : undefined;
}

export function encodeFavoriteCursor(
  sort: FavoritesSortKey,
  row: FavoriteWithWork,
): string {
  if (sort === "addedAt") {
    return encodeTimestampCursor(row.createdAt, row.id);
  }
  if (sort === "title") {
    return encodeTitleCursor(row.title, row.id);
  }
  if (sort === "seasonYear") {
    return encodeSeasonYearCursor(row.seasonYear, row.seasonName, row.id);
  }
  return encodeWatchersCountCursor(row.watchersCount, row.id);
}

export function favoritesRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async getMyFavoriteIds(): Promise<number[]> {
      const rows = await db
        .select({ annictWorkId: favorites.annictWorkId })
        .from(favorites)
        .where(eq(favorites.userId, currentUserId))
        .orderBy(desc(favorites.createdAt), desc(favorites.id));
      return rows.map((row) => row.annictWorkId);
    },

    async listMyFavoritesPage(opts: {
      sort: FavoritesSortKey;
      cursor?: FavoritePageCursor | undefined;
      limit: number;
      q?: string | undefined;
    }): Promise<{
      items: FavoriteWithWork[];
      hasMore: boolean;
      totalCount: number;
      allCount: number;
    }> {
      const filterConditions: SQL[] = [eq(favorites.userId, currentUserId)];
      const searchCond = buildWorkSearchCondition(opts.q);
      if (searchCond) filterConditions.push(searchCond);

      let cursorCondition: SQL | undefined;
      if (opts.cursor) {
        if (opts.cursor.sort === "addedAt") {
          cursorCondition = buildTimestampCursorCondition(
            favorites.createdAt,
            favorites.id,
            opts.cursor.value,
          );
        } else if (opts.cursor.sort === "title") {
          cursorCondition = buildTitleCursorCondition(
            favorites.id,
            opts.cursor.value,
          );
        } else if (opts.cursor.sort === "seasonYear") {
          cursorCondition = buildSeasonYearCursorCondition(
            favorites.id,
            opts.cursor.value,
          );
        } else {
          cursorCondition = buildWatchersCountCursorCondition(
            favorites.id,
            opts.cursor.value,
          );
        }
      }

      const orderByClauses =
        opts.sort === "addedAt"
          ? [desc(favorites.createdAt), desc(favorites.id)]
          : opts.sort === "title"
            ? [asc(annictWorks.title), desc(favorites.id)]
            : opts.sort === "seasonYear"
              ? [
                  desc(seasonHasYearExpr),
                  desc(seasonYearCoalesceExpr),
                  desc(seasonRankExpr),
                  desc(favorites.id),
                ]
              : [
                  desc(watchersHasValueExpr),
                  desc(watchersCoalesceExpr),
                  desc(favorites.id),
                ];

      const [rows, filteredCountRows, allCountRows] = await db.batch([
        db
          .select({
            id: favorites.id,
            userId: favorites.userId,
            annictWorkId: favorites.annictWorkId,
            createdAt: favorites.createdAt,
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
          })
          .from(favorites)
          .innerJoin(
            annictWorks,
            eq(favorites.annictWorkId, annictWorks.annictWorkId),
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
          .from(favorites)
          .innerJoin(
            annictWorks,
            eq(favorites.annictWorkId, annictWorks.annictWorkId),
          )
          .where(and(...filterConditions)),
        db
          .select({ total: count() })
          .from(favorites)
          .where(eq(favorites.userId, currentUserId)),
      ]);

      return {
        items: rows.slice(0, opts.limit),
        hasMore: rows.length > opts.limit,
        totalCount: filteredCountRows[0]?.total ?? 0,
        allCount: allCountRows[0]?.total ?? 0,
      };
    },

    async addFavorite(
      annictWorkId: number,
    ): Promise<{ favorite: Favorite; inserted: boolean }> {
      const now = new Date();
      const res = await db
        .insert(favorites)
        .values({ userId: currentUserId, annictWorkId, createdAt: now })
        .onConflictDoNothing();
      const favorite = await db.query.favorites.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.annictWorkId, annictWorkId)),
      });
      if (!favorite) throw new Error("推しの登録に失敗しました");
      return { favorite, inserted: res.meta.changes === 1 };
    },

    async removeFavorite(annictWorkId: number): Promise<void> {
      await db
        .delete(favorites)
        .where(
          and(
            eq(favorites.userId, currentUserId),
            eq(favorites.annictWorkId, annictWorkId),
          ),
        );
    },
  };
}
