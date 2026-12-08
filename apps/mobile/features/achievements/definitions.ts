import type { ComponentProps } from "react";
import type Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import type {
  Achievement,
  AchievementKind,
  AchievementsResponse,
} from "./types";

type IconName = ComponentProps<typeof Ionicons>["name"];

export function achievementName(
  t: TFunction,
  achievement: Pick<Achievement, "kind" | "threshold">,
): string {
  switch (achievement.kind) {
    case "watch_count":
      return achievement.threshold == null
        ? t("視聴数")
        : t("視聴 {{count}} 作品", { count: achievement.threshold });
    case "record_streak":
      return achievement.threshold == null
        ? t("連続記録")
        : t("{{count}} 週連続記録", { count: achievement.threshold });
    case "season_completion":
      return t("今期完走");
  }
}

export function achievementDescription(
  t: TFunction,
  kind: AchievementKind,
): string {
  switch (kind) {
    case "watch_count":
      return t("視聴済みにした作品の累計数");
    case "record_streak":
      return t("毎週なにか記録した週が続いた最長の連続週数");
    case "season_completion":
      return t("今期放送の作品の全話を記録する");
  }
}

export function achievementIconName(kind: AchievementKind): IconName {
  switch (kind) {
    case "watch_count":
      return "medal-outline";
    case "record_streak":
      return "flame-outline";
    case "season_completion":
      return "ribbon-outline";
  }
}

export function achievementEarnedKey(
  achievement: Pick<Achievement, "id" | "kind">,
  season: string,
): string {
  return achievement.kind === "season_completion"
    ? `${achievement.id}@${season}`
    : achievement.id;
}

export function earnedAchievementKeys(
  response: Pick<AchievementsResponse, "achievements" | "season">,
): string[] {
  return response.achievements
    .filter((a) => a.earned)
    .map((a) => achievementEarnedKey(a, response.season));
}

export function diffNewlyEarned(
  response: Pick<AchievementsResponse, "achievements" | "season">,
  seenKeys: ReadonlySet<string>,
): Achievement[] {
  return response.achievements.filter(
    (a) => a.earned && !seenKeys.has(achievementEarnedKey(a, response.season)),
  );
}

export function mergeSeenKeys(
  seenKeys: ReadonlySet<string>,
  earnedKeys: readonly string[],
): Set<string> {
  return new Set([...seenKeys, ...earnedKeys]);
}

export function achievementBadgeLabel(
  t: TFunction,
  kind: AchievementKind,
  achievements: readonly {
    kind: string;
    threshold: number | null;
    earned: boolean;
  }[],
): string {
  const items = achievements
    .filter((a) => a.kind === kind)
    .sort((a, b) => (b.threshold ?? 0) - (a.threshold ?? 0));
  const earned = items.find((a) => a.earned);
  const threshold = (earned ?? items[items.length - 1])?.threshold ?? null;
  const name = achievementName(t, { kind, threshold });
  return earned ? name : t("{{name}}（未獲得）", { name });
}

export function achievementShareMessage(
  t: TFunction,
  achievement: Pick<Achievement, "kind" | "threshold">,
): string {
  return t("アニ名刺で実績「{{name}}」を獲得したよ！ #アニ名刺", {
    name: achievementName(t, achievement),
  });
}
