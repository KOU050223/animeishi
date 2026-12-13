import { JST_OFFSET_MS } from "@api/lib/jst";
import {
  WATCH_COUNT_TIERS,
  RECORD_STREAK_TIERS,
  achievementId,
  type AchievementKind,
} from "./definitions";

type AchievementProgress = {
  current: number;
  target: number | null;
};

export type Achievement = {
  id: string;
  kind: AchievementKind;
  threshold: number | null;
  earned: boolean;
  available: boolean;
  progress: AchievementProgress;
  work?: { annictWorkId: number; title: string };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_WEEK = 7;
// エポック日 0（1970-01-01）は木曜。3 日足すと月曜が週の境目になる。
const EPOCH_THURSDAY_TO_MONDAY_SHIFT_DAYS = 3;

/** JST の月曜始まりの週番号。 */
export function jstWeekIndex(timestampMs: number): number {
  const dayIndex = Math.floor((timestampMs + JST_OFFSET_MS) / DAY_MS);
  return Math.floor(
    (dayIndex + EPOCH_THURSDAY_TO_MONDAY_SHIFT_DAYS) / DAYS_PER_WEEK,
  );
}

export type WeeklyStreakStats = {
  currentWeeks: number;
  bestWeeks: number;
};

export function computeWeeklyStreak(
  recordedAts: readonly number[],
  nowMs: number,
): WeeklyStreakStats {
  const weeks = [...new Set(recordedAts.map(jstWeekIndex))].toSorted(
    (a, b) => a - b,
  );
  if (weeks.length === 0) return { currentWeeks: 0, bestWeeks: 0 };

  let run = 1;
  let best = 1;
  for (let i = 1; i < weeks.length; i++) {
    run = weeks[i]! === weeks[i - 1]! + 1 ? run + 1 : 1;
    if (run > best) best = run;
  }

  const thisWeek = jstWeekIndex(nowMs);
  const lastWeek = weeks[weeks.length - 1]!;
  const alive = lastWeek === thisWeek || lastWeek === thisWeek - 1;
  let tail = 1;
  for (
    let i = weeks.length - 1;
    i > 0 && weeks[i]! === weeks[i - 1]! + 1;
    i--
  ) {
    tail += 1;
  }
  return { currentWeeks: alive ? tail : 0, bestWeeks: best };
}

export function evaluateWatchCount(watchedCount: number): Achievement[] {
  return WATCH_COUNT_TIERS.map((threshold) => ({
    id: achievementId("watch_count", threshold),
    kind: "watch_count" as const,
    threshold,
    earned: watchedCount >= threshold,
    available: true,
    progress: { current: watchedCount, target: threshold },
  }));
}

export function evaluateRecordStreak(streak: WeeklyStreakStats): Achievement[] {
  return RECORD_STREAK_TIERS.map((threshold) => ({
    id: achievementId("record_streak", threshold),
    kind: "record_streak" as const,
    threshold,
    earned: streak.bestWeeks >= threshold,
    available: true,
    progress: { current: streak.currentWeeks, target: threshold },
  }));
}

export type SeasonCandidate = {
  annictWorkId: number;
  title: string;
  recordedEpisodeIds: ReadonlySet<number>;
};

export type SeasonEpisodeMaster = {
  annictWorkId: number;
  episodeIds: readonly number[];
};

export function evaluateSeasonCompletion(
  candidates: readonly SeasonCandidate[],
  masters: ReadonlyMap<number, SeasonEpisodeMaster>,
  available: boolean,
): Achievement {
  const base = {
    id: achievementId("season_completion", null),
    kind: "season_completion" as const,
    threshold: null,
    available,
  };
  if (!available) {
    return {
      ...base,
      earned: false,
      progress: { current: 0, target: null },
    };
  }

  let earned:
    | (Achievement & { work: { annictWorkId: number; title: string } })
    | null = null;
  let best: {
    work: SeasonCandidate;
    recorded: number;
    total: number;
    ratio: number;
  } | null = null;

  for (const work of candidates) {
    const master = masters.get(work.annictWorkId);
    if (!master || master.episodeIds.length === 0) continue;
    const total = master.episodeIds.length;
    let recorded = 0;
    for (const id of master.episodeIds) {
      if (work.recordedEpisodeIds.has(id)) recorded += 1;
    }
    if (recorded >= total) {
      earned = {
        ...base,
        earned: true,
        progress: { current: total, target: total },
        work: { annictWorkId: work.annictWorkId, title: work.title },
      };
      break;
    }
    const ratio = recorded / total;
    if (
      !best ||
      ratio > best.ratio ||
      (ratio === best.ratio && recorded > best.recorded)
    ) {
      best = { work, recorded, total, ratio };
    }
  }

  if (earned) return earned;
  return {
    ...base,
    earned: false,
    progress: best
      ? { current: best.recorded, target: best.total }
      : { current: 0, target: null },
    ...(best
      ? {
          work: {
            annictWorkId: best.work.annictWorkId,
            title: best.work.title,
          },
        }
      : {}),
  };
}
