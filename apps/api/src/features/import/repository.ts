import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@/db/client";
import {
  danimeEpisodeImportItems,
  danimeEpisodeImportJobs,
  danimeEpisodeImportWorks,
} from "@/db/schema";
import type {
  DanimeEpisodeImportItem,
  DanimeEpisodeImportJob,
  DanimeEpisodeImportWork,
  DanimeEpisodeItemStatus,
  DanimeEpisodeJobStatus,
} from "@/db/schema";

export const RUNNING_JOB_STATUSES: readonly DanimeEpisodeJobStatus[] = [
  "matching",
  "writing",
];

const BATCH_STATEMENTS = 10;

export type DanimeEpisodeJobWorkRef = {
  id: number;
  annictWorkId: number;
};

export function episodeImportJobRepository(db: DrizzleDb) {
  return {
    async createJob(id: string, userId: string): Promise<void> {
      const now = new Date();
      await db.insert(danimeEpisodeImportJobs).values({
        id,
        userId,
        status: "matching",
        workflowInstanceId: id,
        createdAt: now,
        updatedAt: now,
      });
    },

    async getJob(id: string): Promise<DanimeEpisodeImportJob | undefined> {
      return db.query.danimeEpisodeImportJobs.findFirst({
        where: eq(danimeEpisodeImportJobs.id, id),
      });
    },

    async getLatestJobForUser(
      userId: string,
    ): Promise<DanimeEpisodeImportJob | undefined> {
      return db.query.danimeEpisodeImportJobs.findFirst({
        where: eq(danimeEpisodeImportJobs.userId, userId),
        orderBy: desc(danimeEpisodeImportJobs.createdAt),
      });
    },

    async getRunningJobForUser(
      userId: string,
    ): Promise<DanimeEpisodeImportJob | undefined> {
      return db.query.danimeEpisodeImportJobs.findFirst({
        where: and(
          eq(danimeEpisodeImportJobs.userId, userId),
          inArray(danimeEpisodeImportJobs.status, [...RUNNING_JOB_STATUSES]),
        ),
        orderBy: desc(danimeEpisodeImportJobs.createdAt),
      });
    },

    async setJobInstanceId(
      jobId: string,
      instanceId: string,
      expectedCurrentId?: string,
    ): Promise<void> {
      await db
        .update(danimeEpisodeImportJobs)
        .set({ workflowInstanceId: instanceId, updatedAt: new Date() })
        .where(
          and(
            eq(danimeEpisodeImportJobs.id, jobId),
            expectedCurrentId === undefined
              ? undefined
              : sql`COALESCE(${danimeEpisodeImportJobs.workflowInstanceId}, ${danimeEpisodeImportJobs.id}) = ${expectedCurrentId}`,
          ),
        );
    },

    async insertJobWorks(
      rows: {
        jobId: string;
        danimeWorkId: string;
        annictWorkId: number;
        episodesJson: string;
      }[],
    ): Promise<void> {
      // D1 は 1 文あたり 100 バインド変数まで。4 変数/行なので
      // 20 行ずつに分けて挿入する（26 行で上限超過になる）。
      // 文ごとに実行するとサブリクエストがその都度消費されるため
      // （issue #701）、db.batch でまとめて実行数を減らす。
      const statements: BatchItem<"sqlite">[] = [];
      for (let i = 0; i < rows.length; i += 20) {
        statements.push(
          db.insert(danimeEpisodeImportWorks).values(rows.slice(i, i + 20)),
        );
      }
      for (let i = 0; i < statements.length; i += BATCH_STATEMENTS) {
        await db.batch(
          statements.slice(i, i + BATCH_STATEMENTS) as [
            BatchItem<"sqlite">,
            ...BatchItem<"sqlite">[],
          ],
        );
      }
    },

    async listJobWorkRefs(jobId: string): Promise<DanimeEpisodeJobWorkRef[]> {
      return db
        .select({
          id: danimeEpisodeImportWorks.id,
          annictWorkId: danimeEpisodeImportWorks.annictWorkId,
        })
        .from(danimeEpisodeImportWorks)
        .where(eq(danimeEpisodeImportWorks.jobId, jobId))
        .orderBy(asc(danimeEpisodeImportWorks.id));
    },

    async getJobWork(id: number): Promise<DanimeEpisodeImportWork | undefined> {
      return db.query.danimeEpisodeImportWorks.findFirst({
        where: eq(danimeEpisodeImportWorks.id, id),
      });
    },

    async insertJobItems(
      rows: {
        jobId: string;
        annictWorkId: number;
        annictEpisodeId: number;
        episodeNodeId: string;
        status: DanimeEpisodeItemStatus;
      }[],
    ): Promise<void> {
      // D1 は 1 文あたり 100 バインド変数まで。6 変数/行なので
      // 15 行ずつに分けて挿入する（17 行で上限超過になる）。
      // 文ごとに実行するとサブリクエストがその都度消費されるため
      // （issue #701）、db.batch でまとめて実行数を減らす。
      const now = new Date();
      const statements: BatchItem<"sqlite">[] = [];
      for (let i = 0; i < rows.length; i += 15) {
        statements.push(
          db
            .insert(danimeEpisodeImportItems)
            .values(
              rows.slice(i, i + 15).map((r) => ({ ...r, updatedAt: now })),
            ),
        );
      }
      for (let i = 0; i < statements.length; i += BATCH_STATEMENTS) {
        await db.batch(
          statements.slice(i, i + BATCH_STATEMENTS) as [
            BatchItem<"sqlite">,
            ...BatchItem<"sqlite">[],
          ],
        );
      }
    },

    async listItemEpisodeIdsIn(
      jobId: string,
      annictEpisodeIds: number[],
    ): Promise<Set<number>> {
      if (annictEpisodeIds.length === 0) return new Set();
      const rows = await db
        .select({ annictEpisodeId: danimeEpisodeImportItems.annictEpisodeId })
        .from(danimeEpisodeImportItems)
        .where(
          and(
            eq(danimeEpisodeImportItems.jobId, jobId),
            inArray(danimeEpisodeImportItems.annictEpisodeId, annictEpisodeIds),
          ),
        );
      return new Set(rows.map((r) => r.annictEpisodeId));
    },

    async latestItemActivityAt(jobId: string): Promise<Date | null> {
      const [row] = await db
        .select({ updatedAt: danimeEpisodeImportItems.updatedAt })
        .from(danimeEpisodeImportItems)
        .where(eq(danimeEpisodeImportItems.jobId, jobId))
        .orderBy(desc(danimeEpisodeImportItems.updatedAt))
        .limit(1);
      return row?.updatedAt ?? null;
    },

    async listPendingItems(
      jobId: string,
      limit: number,
    ): Promise<DanimeEpisodeImportItem[]> {
      return db
        .select()
        .from(danimeEpisodeImportItems)
        .where(
          and(
            eq(danimeEpisodeImportItems.jobId, jobId),
            eq(danimeEpisodeImportItems.status, "pending"),
          ),
        )
        .orderBy(asc(danimeEpisodeImportItems.id))
        .limit(limit);
    },

    async finishItem(
      jobId: string,
      itemId: number,
      status: "done" | "failed" | "skipped",
      error?: string,
    ): Promise<void> {
      const now = new Date();
      const counter =
        status === "done"
          ? { done: sql`${danimeEpisodeImportJobs.done} + 1` }
          : status === "failed"
            ? { failed: sql`${danimeEpisodeImportJobs.failed} + 1` }
            : {
                skipped: sql`${danimeEpisodeImportJobs.skipped} + 1`,
                total: sql`MAX(0, ${danimeEpisodeImportJobs.total} - 1)`,
              };
      await db.batch([
        db
          .update(danimeEpisodeImportItems)
          .set({ status, error: error ?? null, updatedAt: now })
          .where(eq(danimeEpisodeImportItems.id, itemId)),
        db
          .update(danimeEpisodeImportJobs)
          .set({ ...counter, updatedAt: now })
          .where(eq(danimeEpisodeImportJobs.id, jobId)),
      ]);
    },

    async finalizeJobMatchCounts(jobId: string): Promise<void> {
      await db
        .update(danimeEpisodeImportJobs)
        .set({
          total: sql`(SELECT COUNT(*) FROM danime_episode_import_items WHERE job_id = ${jobId} AND status = 'pending')`,
          skipped: sql`(SELECT COUNT(*) FROM danime_episode_import_items WHERE job_id = ${jobId} AND status = 'skipped')`,
          unmatched: sql`MAX(0, (SELECT COUNT(*) FROM danime_episode_import_works w, json_each(w.episodes_json) e WHERE w.job_id = ${jobId} AND json_extract(e.value, '$.watched') = 1) - (SELECT COUNT(*) FROM danime_episode_import_items WHERE job_id = ${jobId}))`,
          updatedAt: new Date(),
        })
        .where(eq(danimeEpisodeImportJobs.id, jobId));
    },

    async setJobStatus(
      jobId: string,
      status: DanimeEpisodeJobStatus,
      error?: string,
    ): Promise<void> {
      await db
        .update(danimeEpisodeImportJobs)
        .set({ status, error: error ?? null, updatedAt: new Date() })
        .where(eq(danimeEpisodeImportJobs.id, jobId));
    },

    async settleJobStatus(
      jobId: string,
      status: DanimeEpisodeJobStatus,
      error: string | undefined,
      expectedInstanceId: string,
    ): Promise<boolean> {
      const res = await db
        .update(danimeEpisodeImportJobs)
        .set({ status, error: error ?? null, updatedAt: new Date() })
        .where(
          and(
            eq(danimeEpisodeImportJobs.id, jobId),
            inArray(danimeEpisodeImportJobs.status, [...RUNNING_JOB_STATUSES]),
            sql`COALESCE(${danimeEpisodeImportJobs.workflowInstanceId}, ${danimeEpisodeImportJobs.id}) = ${expectedInstanceId}`,
          ),
        );
      return res.meta.changes > 0;
    },
  };
}
