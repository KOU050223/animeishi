import { and, eq, inArray } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { episodeRecords } from "@api/db/schema";
import type { EpisodeRecord, NewEpisodeRecord } from "@api/db/schema";

export type AnnictRecordLogEntry = {
  annictRecordId: number;
  recordNodeId: string;
  annictEpisodeId: number;
  recordedAt: Date;
};

export function episodeRecordsRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async listByWork(annictWorkId: number): Promise<EpisodeRecord[]> {
      return db.query.episodeRecords.findMany({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.annictWorkId, annictWorkId)),
      });
    },

    async insertRecord(
      row: Omit<NewEpisodeRecord, "id" | "userId" | "createdAt">,
    ): Promise<void> {
      await db
        .insert(episodeRecords)
        .values({ ...row, userId: currentUserId, createdAt: new Date() })
        .onConflictDoNothing();
    },

    async syncAnnictRecords(
      annictWorkId: number,
      records: AnnictRecordLogEntry[],
      episodeNodeIds: ReadonlyMap<number, string>,
      reconcile: boolean,
    ): Promise<void> {
      const existing = await db.query.episodeRecords.findMany({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.annictWorkId, annictWorkId)),
      });
      const existingByRecordId = new Map(
        existing
          .filter((r) => r.annictRecordId != null)
          .map((r) => [r.annictRecordId as number, r]),
      );

      const now = new Date();
      const fetchedIds = new Set<number>();

      for (const rec of records) {
        fetchedIds.add(rec.annictRecordId);
        const episodeNodeId = episodeNodeIds.get(rec.annictEpisodeId) ?? null;
        const prev = existingByRecordId.get(rec.annictRecordId);
        if (!prev) {
          await db
            .insert(episodeRecords)
            .values({
              userId: currentUserId,
              annictWorkId,
              annictEpisodeId: rec.annictEpisodeId,
              episodeNodeId,
              annictRecordId: rec.annictRecordId,
              recordNodeId: rec.recordNodeId,
              source: "annict",
              recordedAt: rec.recordedAt,
              createdAt: now,
            })
            .onConflictDoNothing();
          continue;
        }
        if (
          (prev.recordNodeId == null && rec.recordNodeId) ||
          (prev.episodeNodeId == null && episodeNodeId)
        ) {
          await db
            .update(episodeRecords)
            .set({
              recordNodeId: prev.recordNodeId ?? rec.recordNodeId,
              episodeNodeId: prev.episodeNodeId ?? episodeNodeId,
            })
            .where(eq(episodeRecords.id, prev.id));
        }
      }

      if (!reconcile) return;

      const staleIds = [...existingByRecordId.keys()].filter(
        (id) => !fetchedIds.has(id),
      );
      if (staleIds.length === 0) return;
      await db
        .delete(episodeRecords)
        .where(
          and(
            eq(episodeRecords.userId, currentUserId),
            eq(episodeRecords.annictWorkId, annictWorkId),
            inArray(episodeRecords.annictRecordId, staleIds),
          ),
        );
    },

    async deleteByEpisode(annictEpisodeId: number): Promise<void> {
      await db
        .delete(episodeRecords)
        .where(
          and(
            eq(episodeRecords.userId, currentUserId),
            eq(episodeRecords.annictEpisodeId, annictEpisodeId),
          ),
        );
    },
  };
}
