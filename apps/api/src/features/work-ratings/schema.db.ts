import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  unique,
  check,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";
import { annictWorks } from "@api/features/works/schema.db";

export const WORK_RATINGS = ["bad", "good", "great"] as const;
export type WorkRatingValue = (typeof WORK_RATINGS)[number];

export const workRatings = sqliteTable(
  "work_ratings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    rating: text("rating", { enum: WORK_RATINGS }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    unique("work_ratings_user_work_unique").on(t.userId, t.annictWorkId),
    index("work_ratings_user_idx").on(t.userId),
    check(
      "work_ratings_rating_check",
      sql`${t.rating} IN ('bad', 'good', 'great')`,
    ),
  ],
);

export type WorkRating = typeof workRatings.$inferSelect;
