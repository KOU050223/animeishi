import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { users } from "../users/schema.db";

/**
 * 今期完走は Annict の話数マスタが要り、本人のトークンでしか判定できない。
 * 本人が実績の画面を開いて判定したときの結果を残し、他人にはこれを見せる。
 */
export const seasonCompletions = sqliteTable(
  "season_completions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seasonName: text("season_name").notNull(),
    annictWorkId: integer("annict_work_id").notNull(),
    title: text("title").notNull(),
    earnedAt: integer("earned_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.seasonName] })],
);
