import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";

export const FRIEND_THANKS_PRESET_KEYS = [
  "thanks_for_card",
  "enjoyed_talking",
  "see_you_again",
  "recommendations",
] as const;
export type FriendThanksPresetKey = (typeof FRIEND_THANKS_PRESET_KEYS)[number];

export const friendThanks = sqliteTable(
  "friend_thanks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    presetKey: text("preset_key", {
      enum: FRIEND_THANKS_PRESET_KEYS,
    }).notNull(),
    body: text("body"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    readAt: integer("read_at", { mode: "timestamp" }),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
  },
  (t) => [
    index("friend_thanks_recipient_idx").on(t.recipientId),
    index("friend_thanks_sender_recipient_idx").on(t.senderId, t.recipientId),
  ],
);
