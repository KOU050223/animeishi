import type { DrizzleDb } from "@api/db/client";
import { currentAnnictSeason } from "@api/lib/annict/client";
import { achievementId } from "./definitions";
import { achievementsRepository } from "./repository";
import {
  computeWeeklyStreak,
  evaluateRecordStreak,
  evaluateWatchCount,
  type Achievement,
} from "./service";

export type EarnedAchievement = Pick<
  Achievement,
  "id" | "kind" | "threshold" | "work"
>;

/**
 * 他人に見せる獲得済みの実績。視聴数と連続記録は D1 から計算し、今期完走は
 * 本人が実績の画面を開いたときに残した判定結果（season_completions）を使う。
 */
export async function earnedAchievementsOf(
  db: DrizzleDb,
  userId: string,
  now = Date.now(),
): Promise<EarnedAchievement[]> {
  const repo = achievementsRepository(db, userId);
  const [watchedCount, recordedAts, completion] = await Promise.all([
    repo.countWatched(),
    repo.listRecordedAts(),
    repo.findSeasonCompletion(currentAnnictSeason()),
  ]);
  const earned: EarnedAchievement[] = [
    ...evaluateWatchCount(watchedCount),
    ...evaluateRecordStreak(computeWeeklyStreak(recordedAts, now)),
  ]
    .filter((a) => a.earned)
    .map(({ id, kind, threshold }) => ({ id, kind, threshold }));
  if (completion) {
    earned.push({
      id: achievementId("season_completion", null),
      kind: "season_completion",
      threshold: null,
      work: completion,
    });
  }
  return earned;
}
