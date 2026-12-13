import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";

export const analyses = sqliteTable("analyses", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  summary: text("summary"),
  payloadJson: text("payload_json"),
  inputHash: text("input_hash"),
  workCount: integer("work_count"),
  generatedAt: integer("generated_at", { mode: "timestamp" }),
  windowStartedAt: integer("window_started_at", {
    mode: "timestamp",
  }).notNull(),
  generationCount: integer("generation_count").notNull(),
});

export const recommendations = sqliteTable("recommendations", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  worksJson: text("works_json"),
  inputHash: text("input_hash"),
  generatedAt: integer("generated_at", { mode: "timestamp" }),
  windowStartedAt: integer("window_started_at", {
    mode: "timestamp",
  }).notNull(),
  generationCount: integer("generation_count").notNull(),
});

export type Analysis = typeof analyses.$inferSelect;
export type Recommendation = typeof recommendations.$inferSelect;
