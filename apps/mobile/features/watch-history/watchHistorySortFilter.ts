import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import { compareBroadcastSeason } from "@mobile/features/works/broadcastSeason";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

export const WATCH_HISTORY_SORT_KEYS = [
  "updatedAt",
  "seasonYear",
  "watchersCount",
] as const;
export type WatchHistorySortKey = (typeof WATCH_HISTORY_SORT_KEYS)[number];

export const WATCH_HISTORY_SORT_LABELS: Record<
  WatchHistorySortKey,
  TranslationKey
> = {
  updatedAt: "更新日順",
  seasonYear: "放送年順",
  watchersCount: "視聴者数順",
};

export type WatchHistoryDecade = number | "unknown";

export type WatchHistoryFilters = {
  decade: WatchHistoryDecade | null;
  states: readonly WatchState[];
};

export const NO_WATCH_HISTORY_FILTERS: WatchHistoryFilters = {
  decade: null,
  states: [],
};

type WatchHistoryEntry = {
  state: WatchState;
  seasonYear: number | null;
  seasonName?: string | null;
  watchersCount: number | null;
};

export function isWatchHistoryFilterActive(
  filters: WatchHistoryFilters,
): boolean {
  return filters.decade !== null || filters.states.length > 0;
}

export function yearToDecade(year: number): number {
  return Math.floor(year / 10) * 10;
}

export function collectWatchHistoryDecades(
  items: Pick<WatchHistoryEntry, "seasonYear">[],
): WatchHistoryDecade[] {
  const decades = new Set<number>();
  let hasUnknown = false;
  for (const item of items) {
    if (item.seasonYear == null) hasUnknown = true;
    else decades.add(yearToDecade(item.seasonYear));
  }
  const sorted = [...decades].sort((a, b) => b - a);
  return hasUnknown ? [...sorted, "unknown"] : sorted;
}

export function filterWatchHistory<T extends WatchHistoryEntry>(
  items: T[],
  filters: WatchHistoryFilters,
): T[] {
  const states = filters.states.length > 0 ? new Set(filters.states) : null;
  return items.filter((item) => {
    if (states && !states.has(item.state)) {
      return false;
    }
    if (filters.decade === "unknown") return item.seasonYear == null;
    if (filters.decade != null) {
      return (
        item.seasonYear != null &&
        yearToDecade(item.seasonYear) === filters.decade
      );
    }
    return true;
  });
}

export function sortWatchHistory<T extends WatchHistoryEntry>(
  items: T[],
  sortKey: WatchHistorySortKey,
): T[] {
  if (sortKey === "updatedAt") return items;
  if (sortKey === "seasonYear") {
    return [...items].sort((a, b) => compareBroadcastSeason(a, b, "desc"));
  }
  return [...items].sort((a, b) => {
    const av = a.watchersCount;
    const bv = b.watchersCount;
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return bv - av;
  });
}
