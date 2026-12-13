import { currentSeason } from "@mobile/components/anime-list/animeListUtils";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";

type WatchingWork = {
  state: WatchState;
  seasonName: string | null;
};

// Annict の seasonName は "<year>-<season>" 形式だが、秋は autumn / fall の
// 両方がデータに混在する。今期判定は SEASON_KEYS（autumn）で行うため、
// 作品側の fall を揃える。
function normalizeSeasonName(seasonName: string): string {
  return seasonName.replace(/-fall$/, "-autumn");
}

export function filterWatchingBySeason<T extends WatchingWork>(
  items: readonly T[],
  season: string,
): T[] {
  return items.filter(
    (item) =>
      item.state === "WATCHING" &&
      item.seasonName != null &&
      normalizeSeasonName(item.seasonName) === season,
  );
}

export function filterCurrentSeasonWatching<T extends WatchingWork>(
  items: readonly T[],
  now: Date = new Date(),
): T[] {
  const { year, key } = currentSeason(now);
  return filterWatchingBySeason(items, `${year}-${key}`);
}
