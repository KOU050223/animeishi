import type { WatchHistoryItem } from "@mobile/features/watch-history/useWatchHistory";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";

interface GenreStat {
  genre: string;
  count: number;
  /** 対象作品数（ジャンル情報あり・視聴予定除く）に対する割合（0〜100） */
  percent: number;
  /** 最大ジャンルに対する相対比率（バー幅用、0〜100） */
  barPercent: number;
}

export interface WatchHistorySummary {
  totalCount: number;
  statusCounts: Record<WatchState, number>;
  /** 視聴予定を除いた視聴開始済み作品のうち、視聴済みの割合（0〜100）。対象 0 件なら null */
  completionRate: number | null;
  topGenres: GenreStat[];
  currentYear: number;
  currentMonth: number;
  yearlyTotal: number;
  /** 1月〜12月（index 0〜11）の今年の視聴・記録作品数 */
  monthlyCounts: number[];
}

export function computeWatchHistorySummary(
  histories: readonly WatchHistoryItem[],
  now: Date = new Date(),
): WatchHistorySummary {
  const statusCounts: Record<WatchState, number> = {
    WATCHING: 0,
    WATCHED: 0,
    WANNA_WATCH: 0,
    ON_HOLD: 0,
    STOP_WATCHING: 0,
  };

  const genreCounts = new Map<string, number>();
  let genreWorkTotal = 0;

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const monthlyCounts = Array.from({ length: 12 }, () => 0);
  let yearlyTotal = 0;

  for (const item of histories) {
    statusCounts[item.state] += 1;

    if (item.state !== "WANNA_WATCH" && item.genres && item.genres.length > 0) {
      genreWorkTotal += 1;
      const seenInWork = new Set<string>();
      for (const rawGenre of item.genres) {
        const genre = rawGenre.trim();
        if (!genre || seenInWork.has(genre)) continue;
        seenInWork.add(genre);
        genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
      }
    }

    if (item.state !== "WANNA_WATCH" && item.updatedAt) {
      const updated = new Date(item.updatedAt);
      if (
        !Number.isNaN(updated.getTime()) &&
        updated.getFullYear() === currentYear
      ) {
        const monthIndex = updated.getMonth();
        if (monthIndex >= 0 && monthIndex < 12) {
          monthlyCounts[monthIndex] = (monthlyCounts[monthIndex] ?? 0) + 1;
          yearlyTotal += 1;
        }
      }
    }
  }

  const startedCount =
    statusCounts.WATCHED +
    statusCounts.WATCHING +
    statusCounts.ON_HOLD +
    statusCounts.STOP_WATCHING;
  const completionRate =
    startedCount > 0
      ? Math.round((statusCounts.WATCHED / startedCount) * 100)
      : null;

  const sortedGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"))
    .slice(0, 4);
  const maxGenreCount = sortedGenres[0]?.[1] ?? 0;

  const topGenres: GenreStat[] = sortedGenres.map(([genre, count]) => ({
    genre,
    count,
    percent:
      genreWorkTotal > 0 ? Math.round((count / genreWorkTotal) * 100) : 0,
    barPercent:
      maxGenreCount > 0 ? Math.round((count / maxGenreCount) * 100) : 0,
  }));

  return {
    totalCount: histories.length,
    statusCounts,
    completionRate,
    topGenres,
    currentYear,
    currentMonth,
    yearlyTotal,
    monthlyCounts,
  };
}

export function matchesWorkSearchQuery(
  item: {
    title: string;
    titleKana?: string | null | undefined;
    titleEn?: string | null | undefined;
  },
  query: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  if (item.title.toLowerCase().includes(normalized)) return true;
  if (item.titleKana?.toLowerCase().includes(normalized)) return true;
  if (item.titleEn?.toLowerCase().includes(normalized)) return true;
  return false;
}
