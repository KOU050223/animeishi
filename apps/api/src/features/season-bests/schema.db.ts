import {
  integer,
  sqliteTable,
  text,
  index,
  unique,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";
import { annictWorks } from "@api/features/works/schema.db";

export const seasonBests = sqliteTable(
  "season_bests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "2026-autumn" の形。秋は autumn に揃えて保存する。 */
    season: text("season").notNull(),
    shareToken: text("share_token").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("season_bests_user_season_unique").on(t.userId, t.season),
    unique("season_bests_share_token_unique").on(t.shareToken),
  ],
);

export const seasonBestItems = sqliteTable(
  "season_best_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    seasonBestId: integer("season_best_id")
      .notNull()
      .references(() => seasonBests.id, { onDelete: "cascade" }),
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [
    unique("season_best_items_best_work_unique").on(
      t.seasonBestId,
      t.annictWorkId,
    ),
    index("season_best_items_best_idx").on(t.seasonBestId),
  ],
);
