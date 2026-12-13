import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  primaryKey,
} from "drizzle-orm/sqlite-core";

const IMAGE_SOURCES = [
  "kitsu",
  "mal",
  "none",
  "anilist",
  "jikan",
  "blocked",
] as const;

export type ImageSource = (typeof IMAGE_SOURCES)[number];

export const annictWorks = sqliteTable(
  "annict_works",
  {
    annictWorkId: integer("annict_work_id").primaryKey(),
    // Annict GraphQL の Work Node ID（Base64）。updateStatus(input.workId) が
    // この Node ID を要求するため、read-through 時に取得して保持する。annictId(Int)
    // とは別物。read-through 前に更新が来た作品では未取得（null）で、その場合は
    // 更新時に searchWorks で解決してから埋める。
    nodeId: text("node_id"),
    title: text("title").notNull(),
    titleKana: text("title_kana"),
    titleEn: text("title_en"),
    seasonName: text("season_name"),
    seasonYear: integer("season_year"),
    imageUrl: text("image_url"),
    malAnimeId: integer("mal_anime_id"),
    resolvedImageUrl: text("resolved_image_url"),
    imageSource: text("image_source", { enum: IMAGE_SOURCES }),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    imageFallbackAttemptedAt: integer("image_fallback_attempted_at", {
      mode: "timestamp",
    }),
    /** R2 に取り込んだフォールバック画像のキー。 */
    imageR2Key: text("image_r2_key"),
    /**
     * 到達を確認した Annict の画像 URL。Annict の画像は規約上 R2 に保存せず
     * （#559 / #636）、この URL へリダイレクトする。
     */
    verifiedAnnictImageUrl: text("verified_annict_image_url"),
    imageR2AttemptedAt: integer("image_r2_attempted_at", {
      mode: "timestamp",
    }),
    malSearchAttemptedAt: integer("mal_search_attempted_at", {
      mode: "timestamp",
    }),
    kitsuAnimeId: integer("kitsu_anime_id"),
    watchersCount: integer("watchers_count"),
    genres: text("genres", { mode: "json" }).$type<string[]>(),
    genresFetchedAt: integer("genres_fetched_at", { mode: "timestamp" }),
    genresAttemptedAt: integer("genres_attempted_at", { mode: "timestamp" }),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("annict_works_pending_mal_idx")
      .on(t.updatedAt)
      .where(sql`${t.malAnimeId} is null`),
    index("annict_works_pending_image_idx")
      .on(t.updatedAt)
      .where(sql`${t.imageSource} is null or ${t.imageSource} = 'none'`),
    index("annict_works_pending_genre_idx")
      .on(t.updatedAt)
      .where(sql`${t.genres} is null or ${t.genres} = '[]'`),
  ],
);

export const annictCharacters = sqliteTable("annict_characters", {
  annictCharacterId: integer("annict_character_id").primaryKey(),
  name: text("name").notNull(),
  nameKana: text("name_kana"),
  nameEn: text("name_en"),
  imageUrl: text("image_url"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const annictWorkCasts = sqliteTable(
  "annict_work_casts",
  {
    annictWorkId: integer("annict_work_id")
      .notNull()
      .references(() => annictWorks.annictWorkId, { onDelete: "cascade" }),
    annictCharacterId: integer("annict_character_id")
      .notNull()
      .references(() => annictCharacters.annictCharacterId, {
        onDelete: "cascade",
      }),
    sortNumber: integer("sort_number").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.annictWorkId, t.annictCharacterId] }),
    index("annict_work_casts_work_idx").on(t.annictWorkId),
  ],
);

export type AnnictWork = typeof annictWorks.$inferSelect;
export type NewAnnictWork = typeof annictWorks.$inferInsert;
export type AnnictCharacter = typeof annictCharacters.$inferSelect;
export type NewAnnictCharacter = typeof annictCharacters.$inferInsert;
