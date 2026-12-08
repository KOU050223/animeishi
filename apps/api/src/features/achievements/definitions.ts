export const ACHIEVEMENT_KINDS = [
  "watch_count",
  "record_streak",
  "season_completion",
] as const;
export type AchievementKind = (typeof ACHIEVEMENT_KINDS)[number];

export const WATCH_COUNT_TIERS = [10, 50, 100, 300, 500, 1000] as const;

export const RECORD_STREAK_TIERS = [4, 12, 26, 52] as const;

export function achievementId(
  kind: AchievementKind,
  threshold: number | null,
): string {
  return threshold == null ? kind : `${kind}_${threshold}`;
}
