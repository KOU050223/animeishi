import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { users } from "@api/features/users/schema.db";
import { annictCharacters, annictWorks } from "@api/features/works/schema.db";

export const TIER_LIST_KINDS = ["season", "character", "custom"] as const;
export type TierListKind = (typeof TIER_LIST_KINDS)[number];

export const tierLists = sqliteTable(
  "tier_lists",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: TIER_LIST_KINDS }).notNull(),
    season: text("season"),
    annictWorkId: integer("annict_work_id").references(
      () => annictWorks.annictWorkId,
      { onDelete: "cascade" },
    ),
    title: text("title").notNull(),
    description: text("description"),
    tiersJson: text("tiers_json").notNull(),
    shareToken: text("share_token"),
    isPublic: integer("is_public", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    check(
      "tier_lists_kind_check",
      sql`${t.kind} IN ('season', 'character', 'custom')`,
    ),
    check(
      "tier_lists_kind_columns_check",
      sql`(${t.kind} = 'season' AND ${t.season} IS NOT NULL AND ${t.annictWorkId} IS NULL)
        OR (${t.kind} = 'character' AND ${t.annictWorkId} IS NOT NULL AND ${t.season} IS NULL)
        OR (${t.kind} = 'custom' AND ${t.season} IS NULL AND ${t.annictWorkId} IS NULL)`,
    ),
    uniqueIndex("tier_lists_user_season_unique")
      .on(t.userId, t.season)
      .where(sql`${t.kind} = 'season'`),
    uniqueIndex("tier_lists_user_work_unique")
      .on(t.userId, t.annictWorkId)
      .where(sql`${t.kind} = 'character'`),
    index("tier_lists_user_idx").on(t.userId),
    index("tier_lists_public_idx").on(t.isPublic),
    unique("tier_lists_share_token_unique").on(t.shareToken),
  ],
);

export const tierListItems = sqliteTable(
  "tier_list_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tierListId: integer("tier_list_id")
      .notNull()
      .references(() => tierLists.id, { onDelete: "cascade" }),
    annictWorkId: integer("annict_work_id").references(
      () => annictWorks.annictWorkId,
      { onDelete: "cascade" },
    ),
    annictCharacterId: integer("annict_character_id").references(
      () => annictCharacters.annictCharacterId,
      { onDelete: "cascade" },
    ),
    tierKey: text("tier_key").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    check(
      "tier_list_items_target_check",
      sql`(${t.annictWorkId} IS NOT NULL) <> (${t.annictCharacterId} IS NOT NULL)`,
    ),
    unique("tier_list_items_list_work_unique").on(t.tierListId, t.annictWorkId),
    unique("tier_list_items_list_character_unique").on(
      t.tierListId,
      t.annictCharacterId,
    ),
    index("tier_list_items_list_idx").on(t.tierListId),
  ],
);

export type TierList = typeof tierLists.$inferSelect;
