import {
  integer,
  sqliteTable,
  text,
  index,
  unique,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";
import { annictWorks } from "@api/features/works/schema.db";

export const workLists = sqliteTable(
  "work_lists",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    shareToken: text("share_token"),
    isPublic: integer("is_public", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("work_lists_user_idx").on(t.userId),
    index("work_lists_public_idx").on(t.isPublic),
    unique("work_lists_share_token_unique").on(t.shareToken),
  ],
);

export const workListItems = sqliteTable(
  "work_list_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workListId: integer("work_list_id")
      .notNull()
      .references(() => workLists.id, { onDelete: "cascade" }),
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [
    unique("work_list_items_list_work_unique").on(t.workListId, t.annictWorkId),
    index("work_list_items_list_idx").on(t.workListId),
  ],
);

export const workListLikes = sqliteTable(
  "work_list_likes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workListId: integer("work_list_id")
      .notNull()
      .references(() => workLists.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("work_list_likes_user_list_unique").on(t.userId, t.workListId),
    index("work_list_likes_list_idx").on(t.workListId),
  ],
);

export type WorkList = typeof workLists.$inferSelect;
