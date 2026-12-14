import { and, desc, eq, inArray } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import {
  annictWorks,
  seasonBestItems,
  seasonBests,
  users,
  watchHistory,
  workRatings,
} from "@api/db/schema";
import type { WorkRatingValue } from "@api/db/schema";
import { SEASON_BEST_MAX_WORKS } from "@animeishi/shared";

export type SeasonBestCandidate = {
  annictWorkId: number;
  title: string;
  imageUrl: string | null;
  resolvedImageUrl: string | null;
  state: "WATCHING" | "WATCHED";
  rating: WorkRatingValue | null;
};

const RATING_RANK: Record<WorkRatingValue | "none", number> = {
  great: 0,
  good: 1,
  none: 2,
  bad: 3,
};

/** Annict の seasonName は秋を fall で返すことがあるので両方を拾う。 */
function seasonNameVariants(season: string): string[] {
  return season.endsWith("-autumn")
    ? [season, season.replace(/-autumn$/, "-fall")]
    : [season];
}

/** そのクールの視聴済み・視聴中の作品を、評価の高い順（同じ評価は更新が新しい順）に返す。 */
export async function fetchSeasonBestCandidates(
  db: DrizzleDb,
  userId: string,
  season: string,
): Promise<SeasonBestCandidate[]> {
  const rows = await db
    .select({
      annictWorkId: watchHistory.annictWorkId,
      title: annictWorks.title,
      imageUrl: annictWorks.imageUrl,
      resolvedImageUrl: annictWorks.resolvedImageUrl,
      state: watchHistory.state,
      rating: workRatings.rating,
    })
    .from(watchHistory)
    .innerJoin(
      annictWorks,
      eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
    )
    .leftJoin(
      workRatings,
      and(
        eq(workRatings.userId, watchHistory.userId),
        eq(workRatings.annictWorkId, watchHistory.annictWorkId),
      ),
    )
    .where(
      and(
        eq(watchHistory.userId, userId),
        inArray(watchHistory.state, ["WATCHING", "WATCHED"]),
        inArray(annictWorks.seasonName, seasonNameVariants(season)),
      ),
    )
    .orderBy(desc(watchHistory.updatedAt));

  return rows
    .map((row) => ({
      ...row,
      state: row.state as SeasonBestCandidate["state"],
    }))
    .toSorted(
      (a, b) =>
        RATING_RANK[a.rating ?? "none"] - RATING_RANK[b.rating ?? "none"],
    );
}

export function suggestSeasonBest(
  candidates: readonly SeasonBestCandidate[],
): number[] {
  return candidates
    .filter((c) => c.rating === "great" || c.rating === "good")
    .slice(0, SEASON_BEST_MAX_WORKS)
    .map((c) => c.annictWorkId);
}

export async function getMySeasonBest(
  db: DrizzleDb,
  userId: string,
  season: string,
): Promise<{ annictWorkIds: number[]; shareToken: string } | null> {
  const best = await db.query.seasonBests.findFirst({
    where: and(eq(seasonBests.userId, userId), eq(seasonBests.season, season)),
    columns: { id: true, shareToken: true },
  });
  if (!best) return null;
  const items = await db
    .select({ annictWorkId: seasonBestItems.annictWorkId })
    .from(seasonBestItems)
    .where(eq(seasonBestItems.seasonBestId, best.id))
    .orderBy(seasonBestItems.position);
  return {
    annictWorkIds: items.map((item) => item.annictWorkId),
    shareToken: best.shareToken,
  };
}

/** 選択を置き換える。共有済みのリンクが切れないよう、共有トークンは初回だけ発行する。 */
export async function saveMySeasonBest(
  db: DrizzleDb,
  userId: string,
  season: string,
  annictWorkIds: readonly number[],
): Promise<string> {
  const now = new Date();
  const [best] = await db
    .insert(seasonBests)
    .values({
      userId,
      season,
      shareToken: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [seasonBests.userId, seasonBests.season],
      set: { updatedAt: now },
    })
    .returning({ id: seasonBests.id, shareToken: seasonBests.shareToken });
  if (!best) throw new Error("season_bests upsert returned no row");

  await db.batch([
    db.delete(seasonBestItems).where(eq(seasonBestItems.seasonBestId, best.id)),
    db.insert(seasonBestItems).values(
      annictWorkIds.map((annictWorkId, position) => ({
        seasonBestId: best.id,
        annictWorkId,
        position,
      })),
    ),
  ]);
  return best.shareToken;
}

export type SharedSeasonBestItem = {
  annictWorkId: number;
  title: string;
  imageUrl: string | null;
  resolvedImageUrl: string | null;
};

export type SharedSeasonBest = {
  season: string;
  ownerUsername: string;
  items: SharedSeasonBestItem[];
};

export async function getSharedSeasonBest(
  db: DrizzleDb,
  token: string,
): Promise<SharedSeasonBest | undefined> {
  const [best] = await db
    .select({
      id: seasonBests.id,
      season: seasonBests.season,
      ownerUsername: users.username,
    })
    .from(seasonBests)
    .innerJoin(users, eq(seasonBests.userId, users.id))
    .where(eq(seasonBests.shareToken, token));
  if (!best) return undefined;

  const items = await db
    .select({
      annictWorkId: seasonBestItems.annictWorkId,
      title: annictWorks.title,
      imageUrl: annictWorks.imageUrl,
      resolvedImageUrl: annictWorks.resolvedImageUrl,
    })
    .from(seasonBestItems)
    .innerJoin(
      annictWorks,
      eq(seasonBestItems.annictWorkId, annictWorks.annictWorkId),
    )
    .where(eq(seasonBestItems.seasonBestId, best.id))
    .orderBy(seasonBestItems.position);
  return { season: best.season, ownerUsername: best.ownerUsername, items };
}
