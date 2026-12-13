import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";

export const EXCHANGE_RECORD_SOURCES = ["qr", "request", "manual"] as const;
export type ExchangeRecordSource = (typeof EXCHANGE_RECORD_SOURCES)[number];

export const exchangeRecords = sqliteTable(
  "exchange_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    friendId: text("friend_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source", { enum: EXCHANGE_RECORD_SOURCES }),
    metAt: integer("met_at", { mode: "timestamp" }).notNull(),
    placeName: text("place_name"),
    eventName: text("event_name"),
    cardSnapshotKey: text("card_snapshot_key"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("exchange_records_owner_friend_idx").on(t.ownerId, t.friendId),
    index("exchange_records_owner_idx").on(t.ownerId),
  ],
);

export type ExchangeRecord = typeof exchangeRecords.$inferSelect;
