import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";

export const PUSH_PLATFORMS = ["ios", "android"] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** Expo Push Token。同じ端末で別のアカウントにサインインし直したら user_id を付け替える。 */
export const pushTokens = sqliteTable(
  "push_tokens",
  {
    token: text("token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: text("platform", { enum: PUSH_PLATFORMS }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("push_tokens_user_idx").on(t.userId)],
);

/** 行が無いユーザーはすべてオンとして扱う。 */
export const notificationSettings = sqliteTable("notification_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  friendActivity: integer("friend_activity", { mode: "boolean" })
    .notNull()
    .default(true),
  friendRequests: integer("friend_requests", { mode: "boolean" })
    .notNull()
    .default(true),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** 活動のまとめを送った日（JST の YYYY-MM-DD）。Cron が再実行されても同じ日に 2 通送らない。 */
export const activityDigestDeliveries = sqliteTable(
  "activity_digest_deliveries",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    digestDate: text("digest_date").notNull(),
    sentAt: integer("sent_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.digestDate] })],
);

/** receipt の確認待ちの Expo Push ticket。確認が済んだら消す。 */
export const pushTickets = sqliteTable(
  "push_tickets",
  {
    ticketId: text("ticket_id").primaryKey(),
    token: text("token").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("push_tickets_created_idx").on(t.createdAt)],
);
