import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  unique,
  check,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";
import { annictWorks } from "@api/features/works/schema.db";

const EPISODE_RECORD_SOURCES = ["animeishi", "annict"] as const;

export const episodeRecords = sqliteTable(
  "episode_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    annictEpisodeId: integer("annict_episode_id").notNull(),
    episodeNodeId: text("episode_node_id"),
    annictRecordId: integer("annict_record_id"),
    recordNodeId: text("record_node_id"),
    source: text("source", { enum: EPISODE_RECORD_SOURCES }).notNull(),
    recordedAt: integer("recorded_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    // Record.annictId は Annict 全体で一意。SQLite の UNIQUE では NULL 同士が
    // 区別されるため、ID を取れなかった行が複数あっても抵触しない。
    unique("episode_records_annict_record_unique").on(t.annictRecordId),
    index("episode_records_user_idx").on(t.userId),
    index("episode_records_user_work_idx").on(t.userId, t.annictWorkId),
    index("episode_records_user_episode_idx").on(t.userId, t.annictEpisodeId),
    check(
      "episode_records_source_check",
      sql`${t.source} IN ('animeishi', 'annict')`,
    ),
  ],
);

export type EpisodeRecord = typeof episodeRecords.$inferSelect;
export type NewEpisodeRecord = typeof episodeRecords.$inferInsert;
