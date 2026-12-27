import { and, eq, sql } from "drizzle-orm";
import { seasonCompletions } from "./schema.db";
import type { DrizzleDb } from "@api/db/client";
import { episodeRecords, watchHistory, annictWorks } from "@api/db/schema";
import type { SeasonCandidate } from "./service";

export function achievementsRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async recordSeasonCompletion(input: {
      seasonName: string;
      annictWorkId: number;
      title: string;
      earnedAt: Date;
    }): Promise<void> {
      await db
        .insert(seasonCompletions)
        .values({ userId: currentUserId, ...input })
        .onConflictDoNothing();
    },

    async findSeasonCompletion(seasonName: string) {
      return db.query.seasonCompletions.findFirst({
        where: and(
          eq(seasonCompletions.userId, currentUserId),
          eq(seasonCompletions.seasonName, seasonName),
        ),
        columns: { annictWorkId: true, title: true },
      });
    },

    async countWatched(): Promise<number> {
      const rows = await db
        .select({ n: sql<number>`count(*)` })
        .from(watchHistory)
        .where(
          and(
            eq(watchHistory.userId, currentUserId),
            eq(watchHistory.state, "WATCHED"),
          ),
        );
      return rows[0]?.n ?? 0;
    },

    async listRecordedAts(): Promise<number[]> {
      const rows = await db
        .select({ recordedAt: episodeRecords.recordedAt })
        .from(episodeRecords)
        .where(eq(episodeRecords.userId, currentUserId));
      return rows.map((r) => r.recordedAt.getTime());
    },

    async listSeasonRecordedEpisodes(
      seasonName: string,
    ): Promise<SeasonCandidate[]> {
      const rows = await db
        .select({
          annictWorkId: episodeRecords.annictWorkId,
          annictEpisodeId: episodeRecords.annictEpisodeId,
          title: annictWorks.title,
        })
        .from(episodeRecords)
        .innerJoin(
          annictWorks,
          eq(episodeRecords.annictWorkId, annictWorks.annictWorkId),
        )
        .where(
          and(
            eq(episodeRecords.userId, currentUserId),
            eq(annictWorks.seasonName, seasonName),
          ),
        );
      const byWork = new Map<
        number,
        Omit<SeasonCandidate, "recordedEpisodeIds"> & {
          recordedEpisodeIds: Set<number>;
        }
      >();
      for (const r of rows) {
        let entry = byWork.get(r.annictWorkId);
        if (!entry) {
          entry = {
            annictWorkId: r.annictWorkId,
            title: r.title,
            recordedEpisodeIds: new Set<number>(),
          };
          byWork.set(r.annictWorkId, entry);
        }
        entry.recordedEpisodeIds.add(r.annictEpisodeId);
      }
      return [...byWork.values()];
    },
  };
}
