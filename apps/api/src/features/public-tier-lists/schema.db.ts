import {
  index,
  integer,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { tierLists } from "@api/features/tier-lists/schema.db";
import { users } from "@api/features/users/schema.db";

export const tierListLikes = sqliteTable(
  "tier_list_likes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tierListId: integer("tier_list_id")
      .notNull()
      .references(() => tierLists.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("tier_list_likes_user_list_unique").on(t.userId, t.tierListId),
    index("tier_list_likes_list_idx").on(t.tierListId),
  ],
);
