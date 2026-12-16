import { compareBroadcastSeason } from "@mobile/features/works/broadcastSeason";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

export const FAVORITES_SORT_KEYS = [
  "addedAt",
  "title",
  "seasonYear",
  "watchersCount",
] as const;

export type FavoritesSortKey = (typeof FAVORITES_SORT_KEYS)[number];

export const FAVORITES_SORT_LABELS: Record<FavoritesSortKey, TranslationKey> = {
  addedAt: "追加日順",
  title: "タイトル順",
  seasonYear: "放送年順",
  watchersCount: "人気順",
};

type FavoriteSortEntry = {
  title: string;
  seasonYear?: number | null | undefined;
  seasonName?: string | null | undefined;
  watchersCount?: number | null | undefined;
};

export function sortFavorites<T extends FavoriteSortEntry>(
  items: readonly T[],
  sortKey: FavoritesSortKey,
): T[] {
  if (sortKey === "addedAt") return [...items];
  if (sortKey === "title") {
    return [...items].sort((a, b) => a.title.localeCompare(b.title, "ja"));
  }
  if (sortKey === "seasonYear") {
    return [...items].sort((a, b) =>
      compareBroadcastSeason(
        {
          seasonYear: a.seasonYear ?? null,
          seasonName: a.seasonName ?? null,
        },
        {
          seasonYear: b.seasonYear ?? null,
          seasonName: b.seasonName ?? null,
        },
        "desc",
      ),
    );
  }
  return [...items].sort((a, b) => {
    const av = a.watchersCount ?? null;
    const bv = b.watchersCount ?? null;
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return bv - av;
  });
}

export function getFavoritesPosterGridLayout(width: number) {
  const numColumns =
    width >= 1280 ? 6 : width >= 1024 ? 5 : width >= 700 ? 4 : 3;
  const gap = 12;
  const horizontalPadding = numColumns === 3 ? 16 : 32;
  const contentWidth = Math.min(
    Math.max(width - horizontalPadding * 2, 0),
    1280,
  );
  const cellWidth = Math.floor(
    (contentWidth - gap * (numColumns - 1)) / numColumns,
  );
  const posterHeight = Math.round(cellWidth * 1.4);
  return {
    numColumns,
    gap,
    contentWidth,
    cellWidth,
    posterHeight,
  };
}
