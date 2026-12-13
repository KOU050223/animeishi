import { and, desc, eq } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { favorites, annictWorks } from "@api/db/schema";
import type { Favorite } from "@api/db/schema";
import type { AnnictWorkMeta } from "../works/repository";

export type FavoriteWithWork = Favorite & AnnictWorkMeta;

export function favoritesRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async getMyFavorites(): Promise<FavoriteWithWork[]> {
      return db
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
        .where(eq(favorites.userId, currentUserId))
        .orderBy(desc(favorites.createdAt));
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
