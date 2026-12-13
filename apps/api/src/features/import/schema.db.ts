import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";

export const DANIME_EPISODE_JOB_STATUSES = [
  "matching",
  "writing",
  "completed",
  "failed",
] as const;
export type DanimeEpisodeJobStatus =
  (typeof DANIME_EPISODE_JOB_STATUSES)[number];

export const danimeEpisodeImportJobs = sqliteTable(
  "danime_episode_import_jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: DANIME_EPISODE_JOB_STATUSES }).notNull(),
    total: integer("total").notNull().default(0),
    done: integer("done").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    unmatched: integer("unmatched").notNull().default(0),
    workflowInstanceId: text("workflow_instance_id"),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("danime_episode_import_jobs_user_idx").on(t.userId),
    uniqueIndex("danime_episode_import_jobs_running_idx")
      .on(t.userId)
      .where(sql`${t.status} IN ('matching', 'writing')`),
    check(
      "danime_episode_import_jobs_status_check",
      sql`${t.status} IN ('matching', 'writing', 'completed', 'failed')`,
    ),
  ],
);

// ジョブの入力（対象作品と dアニメ話一覧）。Workflow はパラメータではなく
// この表から入力を読む（ワークフローのパラメータサイズ上限と、
// 平文トークンを載せない設計の両方のため）。
export const danimeEpisodeImportWorks = sqliteTable(
  "danime_episode_import_works",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    jobId: text("job_id")
      .notNull()
      .references(() => danimeEpisodeImportJobs.id, { onDelete: "cascade" }),
    danimeWorkId: text("danime_work_id").notNull(),
    annictWorkId: integer("annict_work_id").notNull(),
    episodesJson: text("episodes_json").notNull(),
  },
  (t) => [index("danime_episode_import_works_job_idx").on(t.jobId)],
);

const DANIME_EPISODE_ITEM_STATUSES = [
  "pending",
  "done",
  "failed",
  "skipped",
] as const;
export type DanimeEpisodeItemStatus =
  (typeof DANIME_EPISODE_ITEM_STATUSES)[number];

export const danimeEpisodeImportItems = sqliteTable(
  "danime_episode_import_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    jobId: text("job_id")
      .notNull()
      .references(() => danimeEpisodeImportJobs.id, { onDelete: "cascade" }),
    annictWorkId: integer("annict_work_id").notNull(),
    annictEpisodeId: integer("annict_episode_id").notNull(),
    episodeNodeId: text("episode_node_id").notNull(),
    status: text("status", { enum: DANIME_EPISODE_ITEM_STATUSES }).notNull(),
    error: text("error"),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("danime_episode_import_items_job_status_idx").on(t.jobId, t.status),
    check(
      "danime_episode_import_items_status_check",
      sql`${t.status} IN ('pending', 'done', 'failed', 'skipped')`,
    ),
  ],
);

export type DanimeEpisodeImportJob =
  typeof danimeEpisodeImportJobs.$inferSelect;
export type DanimeEpisodeImportWork =
  typeof danimeEpisodeImportWorks.$inferSelect;
export type DanimeEpisodeImportItem =
  typeof danimeEpisodeImportItems.$inferSelect;
