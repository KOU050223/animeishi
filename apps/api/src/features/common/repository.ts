import { sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { currentAnnictSeason } from "@api/lib/annict/client";

type WorkRow = { annictWorkId: number; title: string };

export function commonRepository(db: DrizzleDb, viewerId: string) {
  return {
    async isAllowed(otherId: string): Promise<boolean> {
      if (otherId === viewerId) return false;
      const row = await db.get<{ allowed: number }>(sql`
        SELECT 1 AS allowed FROM friends
        WHERE user_id = ${viewerId} AND friend_id = ${otherId}
          AND NOT EXISTS (
            SELECT 1 FROM blocks
            WHERE (blocker_id = ${viewerId} AND blocked_id = ${otherId})
               OR (blocker_id = ${otherId} AND blocked_id = ${viewerId})
          ) LIMIT 1
      `);
      return !!row;
    },

    /** 共通点は相手の記録から計算するので、どちらかが非公開にしたセクションは使わない */
    async sharedSections(otherId: string) {
      const rows = await db.all<{
        watchHistoryVisibility: string;
        oshiVisibility: string;
      }>(sql`
        SELECT watch_history_visibility AS watchHistoryVisibility,
               oshi_visibility AS oshiVisibility
        FROM users WHERE id IN (${viewerId}, ${otherId})
      `);
      const both = (pick: (r: (typeof rows)[number]) => string) =>
        rows.length === 2 && rows.every((r) => pick(r) !== "private");
      return {
        watchHistory: both((r) => r.watchHistoryVisibility),
        oshi: both((r) => r.oshiVisibility),
      };
    },

    async getCommon(
      otherId: string,
      shared: { watchHistory: boolean; oshi: boolean },
    ) {
      if (!shared.watchHistory) {
        return {
          watchingTogether: [],
          watchedTogetherCount: 0,
          favoriteTogether: [],
          conversationStarters: [],
        };
      }
      const season = currentAnnictSeason();
      const alternateSeason = season.replace(/-autumn$/, "-fall");
      const watchingTogether = await db.all<WorkRow>(sql`
        SELECT w.annict_work_id AS annictWorkId, w.title AS title
        FROM watch_history mine
        JOIN watch_history theirs ON theirs.annict_work_id = mine.annict_work_id
        JOIN annict_works w ON w.annict_work_id = mine.annict_work_id
        WHERE mine.user_id = ${viewerId} AND theirs.user_id = ${otherId}
          AND mine.state = 'WATCHING' AND theirs.state = 'WATCHING'
          AND w.season_name IN (${season}, ${alternateSeason})
        ORDER BY w.annict_work_id LIMIT 3
      `);
      const watched = await db.get<{ count: number }>(sql`
        SELECT count(*) AS count FROM watch_history mine
        JOIN watch_history theirs ON theirs.annict_work_id = mine.annict_work_id
        WHERE mine.user_id = ${viewerId} AND theirs.user_id = ${otherId}
          AND mine.state = 'WATCHED' AND theirs.state = 'WATCHED'
      `);
      const favoriteTogether = !shared.oshi
        ? []
        : await db.all<WorkRow>(sql`
        SELECT w.annict_work_id AS annictWorkId, w.title AS title
        FROM favorites mine
        JOIN favorites theirs ON theirs.annict_work_id = mine.annict_work_id
        JOIN annict_works w ON w.annict_work_id = mine.annict_work_id
        WHERE mine.user_id = ${viewerId} AND theirs.user_id = ${otherId}
        ORDER BY w.annict_work_id LIMIT 3
      `);
      const conversationStarters =
        watchingTogether.length || watched?.count || favoriteTogether.length
          ? []
          : await db.all<WorkRow>(sql`
              SELECT w.annict_work_id AS annictWorkId, w.title AS title
              FROM watch_history theirs
              JOIN annict_works w ON w.annict_work_id = theirs.annict_work_id
              WHERE theirs.user_id = ${otherId} AND theirs.state = 'WATCHING'
                AND w.season_name IN (${season}, ${alternateSeason})
              ORDER BY w.annict_work_id LIMIT 3
            `);
      return {
        watchingTogether,
        watchedTogetherCount: watched?.count ?? 0,
        favoriteTogether,
        conversationStarters,
      };
    },
  };
}
