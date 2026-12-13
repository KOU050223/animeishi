import {
  integer,
  sqliteTable,
  text,
  index,
  primaryKey,
} from "drizzle-orm/sqlite-core";
import { annictWorks } from "@api/features/works/schema.db";

const STAFF_RESOURCE_KINDS = ["person", "organization"] as const;

/**
 * 作品のスタッフ（人物・団体）。人物・団体 → 作品の逆引きに使う（issue #551）。
 * Annict の API には逆引きが無いため、Cron で全作品を巡回して貯める。
 */
export const annictWorkStaffCredits = sqliteTable(
  "annict_work_staff_credits",
  {
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    annictStaffId: integer("annict_staff_id").notNull(),
    resourceKind: text("resource_kind", {
      enum: STAFF_RESOURCE_KINDS,
    }).notNull(),
    resourceAnnictId: integer("resource_annict_id").notNull(),
    /** その作品でのクレジット名 */
    name: text("name").notNull(),
    roleText: text("role_text").notNull(),
    sortNumber: integer("sort_number").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.annictWorkId, t.annictStaffId] }),
    index("annict_work_staff_credits_resource_idx").on(
      t.resourceKind,
      t.resourceAnnictId,
    ),
  ],
);

/** 作品のキャスト（声優と演じたキャラクター）。 */
export const annictWorkCastCredits = sqliteTable(
  "annict_work_cast_credits",
  {
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    annictCastId: integer("annict_cast_id").notNull(),
    personAnnictId: integer("person_annict_id").notNull(),
    personName: text("person_name").notNull(),
    characterName: text("character_name"),
    sortNumber: integer("sort_number").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.annictWorkId, t.annictCastId] }),
    index("annict_work_cast_credits_person_idx").on(t.personAnnictId),
  ],
);

/**
 * Annict の作品を巡回する進み具合。1 回の Cron で少しずつ進め、
 * 巡回し終えたら restart までの間隔を空けてから最初に戻る。
 */
export const annictCreditSweeps = sqliteTable("annict_credit_sweeps", {
  key: text("key").primaryKey(),
  cursor: text("cursor"),
  completedAt: integer("completed_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});
