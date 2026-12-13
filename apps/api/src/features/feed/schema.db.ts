import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  check,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";
import { annictWorks } from "@api/features/works/schema.db";

export const ACTIVITY_TYPES = [
  "watch_status",
  "favorite_added",
  "tier_list_created",
  "tier_list_shared",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const activities = sqliteTable(
  "activities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", { enum: ACTIVITY_TYPES }).notNull(),
    annictWorkId: integer("annict_work_id").references(
      () => annictWorks.annictWorkId,
      { onDelete: "cascade" },
    ),
    meta: text("meta"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("activities_user_idx").on(t.userId),
    check(
      "activities_type_check",
      sql`${t.type} IN ('watch_status', 'favorite_added', 'tier_list_created', 'tier_list_shared')`,
    ),
  ],
);
