import { compareBroadcastSeason } from "@mobile/features/works/broadcastSeason";
import { canonicalAnimeGenre } from "@mobile/features/works/animeGenreTags";

const ANIME_LIST_SORT_KEYS = ["title", "year", "watchersCount"] as const;
export type AnimeListSortKey = (typeof ANIME_LIST_SORT_KEYS)[number];
export type AnimeListSortOrder = "asc" | "desc";

export const ANIME_LIST_SORT_DEFAULT_ORDER: Record<
  AnimeListSortKey,
  AnimeListSortOrder
> = {
  title: "asc",
  year: "asc",
  watchersCount: "desc",
};

export const ANIME_LIST_DEFAULT_SORT_KEY: AnimeListSortKey = "watchersCount";
export const ANIME_LIST_DEFAULT_SORT_ORDER: AnimeListSortOrder =
  ANIME_LIST_SORT_DEFAULT_ORDER[ANIME_LIST_DEFAULT_SORT_KEY];

export const ANIME_LIST_MEDIA_KEYS = [
  "TV",
  "MOVIE",
  "OVA",
  "WEB",
  "OTHER",
] as const;
export type AnimeListMedia = (typeof ANIME_LIST_MEDIA_KEYS)[number];

export const ANIME_LIST_MEDIA_LABELS: Record<AnimeListMedia, string> = {
  TV: "TV",
  MOVIE: "映画",
  OVA: "OVA",
  WEB: "Web",
  OTHER: "その他",
};

export const UNKNOWN_GENRE_KEY = "__unknown_genre__";

export type AnimeListFilters = {
  media: AnimeListMedia | null;
  genres: string[];
};

export const NO_ANIME_LIST_FILTERS: AnimeListFilters = {
  media: null,
  genres: [],
};

type AnimeListFilterEntry = {
  media?: string | null | undefined;
  genres: string[] | null;
};

type AnimeListSortEntry = {
  title: string;
  seasonYear: number | null;
  seasonName?: string | null | undefined;
  watchersCount?: number | null | undefined;
};

export function isAnimeListFilterActive(filters: AnimeListFilters): boolean {
  return filters.media !== null || filters.genres.length > 0;
}

export function animeListFilterCount(filters: AnimeListFilters): number {
  return (filters.media !== null ? 1 : 0) + filters.genres.length;
}

export function collectAnimeGenres(
  items: AnimeListFilterEntry[],
  media: AnimeListMedia | null = null,
  selectedGenres: string[] = [],
): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  let unknownCount = 0;
  for (const item of items) {
    if (media !== null && item.media !== media) continue;
    if (item.genres == null) {
      unknownCount += 1;
      continue;
    }
    for (const genre of new Set(item.genres.map(canonicalAnimeGenre))) {
      counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
  }
  const sorted = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
    .map(([key, count]) => ({ key, count }));
  const selectedWithoutMatches = [
    ...new Set(selectedGenres.map(canonicalAnimeGenre)),
  ]
    .filter((key) => key !== UNKNOWN_GENRE_KEY && !counts.has(key))
    .map((key) => ({ key, count: 0 }));
  const showUnknown =
    unknownCount > 0 || selectedGenres.includes(UNKNOWN_GENRE_KEY);
  return showUnknown
    ? [
        ...sorted,
        ...selectedWithoutMatches,
        { key: UNKNOWN_GENRE_KEY, count: unknownCount },
      ]
    : [...sorted, ...selectedWithoutMatches];
}

export function filterAnimeList<T extends AnimeListFilterEntry>(
  items: T[],
  filters: AnimeListFilters,
): T[] {
  const genres = filters.genres.length > 0 ? new Set(filters.genres) : null;
  return items.filter((item) => {
    if (filters.media !== null && item.media !== filters.media) return false;
    if (!genres) return true;
    if (item.genres == null) return genres.has(UNKNOWN_GENRE_KEY);
    return item.genres.some((genre) => genres.has(canonicalAnimeGenre(genre)));
  });
}

export function sortAnimeList<T extends AnimeListSortEntry>(
  items: T[],
  sortKey: AnimeListSortKey,
  sortOrder: AnimeListSortOrder,
): T[] {
  return [...items].sort((a, b) => {
    if (sortKey === "watchersCount") {
      const av = a.watchersCount ?? null;
      const bv = b.watchersCount ?? null;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return sortOrder === "asc" ? av - bv : bv - av;
    }
    if (sortKey === "year") return compareBroadcastSeason(a, b, sortOrder);
    const cmp = a.title.localeCompare(b.title, "ja");
    return sortOrder === "asc" ? cmp : -cmp;
  });
}
