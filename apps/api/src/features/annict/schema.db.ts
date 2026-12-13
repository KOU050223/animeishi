import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";

export const annictTokens = sqliteTable("annict_tokens", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  encryptedToken: text("encrypted_token").notNull(),
  annictUserId: integer("annict_user_id"),
  scope: text("scope"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export type AnnictToken = typeof annictTokens.$inferSelect;
