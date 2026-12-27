import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    handle: text("handle"),
    bio: text("bio"),
    favoriteQuote: text("favorite_quote"),
    // 公開範囲はセクションごと（docs/17_mypage-design.md）。基本情報に private が無いのは、
    // 交換した相手のフレンド一覧や申請にも名前を出せなくなり、交換が成り立たないため。
    // CHECK 制約をテーブルに足すと drizzle-kit が users を作り直す SQL を出し、
    // 参照する子テーブルが ON DELETE CASCADE で消えうるので、列の CHECK はマイグレーションに手で書く
    basicVisibility: text("basic_visibility", { enum: ["public", "friends"] })
      .notNull()
      .default("public"),
    meishiVisibility: text("meishi_visibility", {
      enum: ["public", "friends", "private"],
    })
      .notNull()
      .default("public"),
    achievementsVisibility: text("achievements_visibility", {
      enum: ["public", "friends", "private"],
    })
      .notNull()
      .default("public"),
    watchHistoryVisibility: text("watch_history_visibility", {
      enum: ["public", "friends", "private"],
    })
      .notNull()
      .default("friends"),
    oshiVisibility: text("oshi_visibility", {
      enum: ["public", "friends", "private"],
    })
      .notNull()
      .default("public"),
    publicListExclusion: text("public_list_exclusion"),
    profileImageUrl: text("profile_image_url"),
    defaultMeishiCardId: text("default_meishi_card_id"),
    watchHistoryShareToken: text("watch_history_share_token"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("users_watch_history_share_token_unique").on(
      t.watchHistoryShareToken,
    ),
    uniqueIndex("users_handle_lower_unique").on(sql`lower(${t.handle})`),
  ],
);

export const userLikes = sqliteTable(
  "user_likes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    likedUserId: text("liked_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("user_likes_user_target_unique").on(t.userId, t.likedUserId),
    index("user_likes_target_idx").on(t.likedUserId),
  ],
);

export const blocks = sqliteTable(
  "blocks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("blocks_blocker_blocked_unique").on(t.blockerId, t.blockedId),
    index("blocks_blocker_idx").on(t.blockerId),
    index("blocks_blocked_idx").on(t.blockedId),
  ],
);

export const deletedUsers = sqliteTable("deleted_users", {
  userId: text("user_id").primaryKey(),
  deletedAt: integer("deleted_at", { mode: "timestamp" }).notNull(),
});

export const userGenres = sqliteTable(
  "user_genres",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    genre: text("genre").notNull(),
  },
  (t) => [
    unique("user_genres_user_genre_unique").on(t.userId, t.genre),
    index("user_genres_user_idx").on(t.userId),
  ],
);

export const deletionFeedbacks = sqliteTable("deletion_feedbacks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  reasons: text("reasons").notNull(),
  freeText: text("free_text"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
