import { and, eq } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { workRatings } from "@api/db/schema";
import type { WorkRating, WorkRatingValue } from "@api/db/schema";

export type MyWorkRating = {
  annictWorkId: number;
  rating: WorkRatingValue;
};

export function workRatingsRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async getMyRating(annictWorkId: number): Promise<WorkRating | undefined> {
      return db.query.workRatings.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.annictWorkId, annictWorkId)),
      });
    },

    async listMyRatings(): Promise<MyWorkRating[]> {
      return db.query.workRatings.findMany({
        columns: { annictWorkId: true, rating: true },
        where: eq(workRatings.userId, currentUserId),
      });
    },

    async upsertMyRating(
      annictWorkId: number,
      rating: WorkRatingValue,
    ): Promise<WorkRating> {
      const now = new Date();
      const [row] = await db
        .insert(workRatings)
        .values({
          userId: currentUserId,
          annictWorkId,
          rating,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [workRatings.userId, workRatings.annictWorkId],
          set: { rating, updatedAt: now },
        })
        .returning();
      if (!row) throw new Error("評価の保存に失敗しました");
      return row;
    },

    async deleteMyRating(annictWorkId: number): Promise<void> {
      await db
        .delete(workRatings)
        .where(
          and(
            eq(workRatings.userId, currentUserId),
            eq(workRatings.annictWorkId, annictWorkId),
          ),
        );
    },
  };
}
