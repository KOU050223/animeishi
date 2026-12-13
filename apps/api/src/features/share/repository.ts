import { desc, eq, or } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import {
  users,
  annictWorks,
  annictCharacters,
  tierLists,
  watchHistory,
  workLists,
} from "@api/db/schema";
import type { TierListKind } from "@api/db/schema";
import {
  fetchTierListItems,
  type TierListItem,
} from "../tier-lists/repository";
import {
  fetchWorkListItems,
  type WorkListItemWithWork,
} from "../work-lists/repository";
import type { WatchState } from "@animeishi/shared";

export async function isKnownImageUrl(
  db: DrizzleDb,
  url: string,
): Promise<boolean> {
  const workRows = await db
    .select({ id: annictWorks.annictWorkId })
    .from(annictWorks)
    .where(
      or(eq(annictWorks.imageUrl, url), eq(annictWorks.resolvedImageUrl, url)),
    )
    .limit(1);
  if (workRows.length > 0) return true;
  const characterRows = await db
    .select({ id: annictCharacters.annictCharacterId })
    .from(annictCharacters)
    .where(eq(annictCharacters.imageUrl, url))
    .limit(1);
  return characterRows.length > 0;
}

export type SharedTierList = {
  kind: TierListKind;
  season: string | null;
  annictWorkId: number | null;
  workTitle: string | null;
  title: string;
  description: string | null;
  tiersJson: string;
  ownerUsername: string;
  items: TierListItem[];
};

export async function getSharedTierList(
  db: DrizzleDb,
  token: string,
): Promise<SharedTierList | undefined> {
  const rows = await db
    .select({
      id: tierLists.id,
      kind: tierLists.kind,
      season: tierLists.season,
      annictWorkId: tierLists.annictWorkId,
      workTitle: annictWorks.title,
      title: tierLists.title,
      description: tierLists.description,
      tiersJson: tierLists.tiersJson,
      ownerUsername: users.username,
    })
    .from(tierLists)
    .innerJoin(users, eq(tierLists.userId, users.id))
    .leftJoin(annictWorks, eq(tierLists.annictWorkId, annictWorks.annictWorkId))
    .where(eq(tierLists.shareToken, token));

  const list = rows[0];
  if (!list) return undefined;

  const items = await fetchTierListItems(db, list.id);
  return {
    kind: list.kind,
    season: list.season,
    annictWorkId: list.annictWorkId,
    workTitle: list.workTitle,
    title: list.title,
    description: list.description,
    tiersJson: list.tiersJson,
    ownerUsername: list.ownerUsername,
    items,
  };
}

export type SharedWorkList = {
  title: string;
  description: string | null;
  ownerUsername: string;
  items: WorkListItemWithWork[];
};

export async function getSharedWorkList(
  db: DrizzleDb,
  token: string,
): Promise<SharedWorkList | undefined> {
  const rows = await db
    .select({
      id: workLists.id,
      title: workLists.title,
      description: workLists.description,
      ownerUsername: users.username,
    })
    .from(workLists)
    .innerJoin(users, eq(workLists.userId, users.id))
    .where(eq(workLists.shareToken, token));

  const list = rows[0];
  if (!list) return undefined;

  const items = await fetchWorkListItems(db, list.id);
  return {
    title: list.title,
    description: list.description,
    ownerUsername: list.ownerUsername,
    items,
  };
}

export type SharedWatchHistoryEntry = {
  entryId: number;
  annictWorkId: number;
  title: string;
  seasonName: string | null;
  seasonYear: number | null;
  state: WatchState;
  updatedAt: Date;
  imageUrl: string | null;
  resolvedImageUrl: string | null;
};

export type SharedWatchHistory = {
  ownerUsername: string;
  items: SharedWatchHistoryEntry[];
};

export async function getSharedWatchHistory(
  db: DrizzleDb,
  token: string,
): Promise<SharedWatchHistory | undefined> {
  const owner = await db.query.users.findFirst({
    where: eq(users.watchHistoryShareToken, token),
    columns: { id: true, username: true },
  });
  if (!owner) return undefined;

  const items = await db
    .select({
      entryId: watchHistory.id,
      annictWorkId: watchHistory.annictWorkId,
      title: annictWorks.title,
      seasonName: annictWorks.seasonName,
      seasonYear: annictWorks.seasonYear,
      state: watchHistory.state,
      updatedAt: watchHistory.updatedAt,
      imageUrl: annictWorks.imageUrl,
      resolvedImageUrl: annictWorks.resolvedImageUrl,
    })
    .from(watchHistory)
    .innerJoin(
      annictWorks,
      eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
    )
    .where(eq(watchHistory.userId, owner.id))
    .orderBy(desc(watchHistory.updatedAt));

  return { ownerUsername: owner.username, items };
}
