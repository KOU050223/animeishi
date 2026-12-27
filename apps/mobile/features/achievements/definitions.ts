import type { ComponentProps } from "react";
import type Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import { seasonBestLabel } from "@mobile/features/season-best/seasonLabel";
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

function achievementShareHeadline(
  t: TFunction,
  achievement: Pick<Achievement, "kind" | "threshold" | "work">,
  season: string,
): string {
  const { kind, threshold, work } = achievement;
  if (kind === "season_completion" && work) {
    return t("{{season}}アニメ「{{title}}」を全話完走しました！", {
      season: seasonBestLabel(season, t),
      title: work.title,
    });
  }
  if (kind === "watch_count" && threshold != null) {
    return t("これまでに見たアニメが {{count}} 作品になりました！", {
      count: threshold,
    });
  }
  if (kind === "record_streak" && threshold != null) {
    return t("{{count}} 週連続でアニメを記録しました！", { count: threshold });
  }
  return t("実績「{{name}}」を獲得しました！", {
    name: achievementName(t, achievement),
  });
}

export function achievementShareMessage(
  t: TFunction,
  {
    achievement,
    season,
    profileUrl,
    appUrl,
  }: {
    achievement: Pick<Achievement, "kind" | "threshold" | "work">;
    season: string;
    /** 誰でも見られる自分の名刺の URL。公開していなければ null。 */
    profileUrl: string | null;
    appUrl: string;
  },
): string {
  return [
    achievementShareHeadline(t, achievement, season),
    profileUrl
      ? t("私のアニメ名刺はこちら")
      : t("アニメの記録と名刺交換は「アニ名刺」で"),
    profileUrl ?? appUrl,
    t("#アニ名刺"),
  ].join("\n");
}
