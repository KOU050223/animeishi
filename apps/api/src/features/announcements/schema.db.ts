import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const ANNOUNCEMENT_PLATFORMS = ["all", "ios", "web"] as const;

/** 起動時に出すお知らせ（issue #978）。登録・公開終了は pnpm task announcements:* で行う */
export const announcements = sqliteTable(
  "announcements",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    titleJa: text("title_ja").notNull(),
    bodyJa: text("body_ja").notNull(),
    titleEn: text("title_en"),
    bodyEn: text("body_en"),
    linkUrl: text("link_url"),
    platforms: text("platforms", { enum: ANNOUNCEMENT_PLATFORMS })
      .notNull()
      .default("all"),
    minAppVersion: text("min_app_version"),
    maxAppVersion: text("max_app_version"),
    startsAt: integer("starts_at", { mode: "timestamp" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("announcements_starts_at_idx").on(t.startsAt)],
);
