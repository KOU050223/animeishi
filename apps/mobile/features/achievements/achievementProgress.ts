import type { Achievement } from "./types";

export function achievementProgressRatio(
  achievement: Pick<Achievement, "earned" | "progress">,
): number {
  if (achievement.earned) return 1;
  const { current, target } = achievement.progress;
  if (target == null || target <= 0) return 0;
  return Math.max(0, Math.min(1, current / target));
}

/**
 * 未獲得かつ判定可能な実績のうち、目標（target）があるものを達成率の高い順に返す。
 * 同率のときは目標値が小さい（達成しやすい）実績を優先する。
 */
export function selectNearlyEarnedAchievements(
  achievements: readonly Achievement[],
  limit = 3,
): Achievement[] {
  return achievements
    .filter(
      (item) =>
        !item.earned &&
        item.available &&
        item.progress.target != null &&
        item.progress.target > 0,
    )
    .sort((a, b) => {
      const ratioDiff =
        achievementProgressRatio(b) - achievementProgressRatio(a);
      if (Math.abs(ratioDiff) > 1e-9) return ratioDiff;
      return (a.progress.target ?? Infinity) - (b.progress.target ?? Infinity);
    })
    .slice(0, limit);
}
