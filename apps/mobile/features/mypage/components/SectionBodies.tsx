import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";
import {
  achievementIconName,
  achievementName,
} from "@mobile/features/achievements/definitions";
import type { PublicProfile } from "@mobile/features/user/publicProfile";

type EarnedAchievement = NonNullable<PublicProfile["achievements"]>[number];

function EmptyText({ children }: { children: string }) {
  return <Text className="text-body text-muted">{children}</Text>;
}

export function EarnedAchievementsBody({
  achievements,
}: {
  achievements: readonly EarnedAchievement[];
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  if (achievements.length === 0) {
    return <EmptyText>{t("まだ実績はありません")}</EmptyText>;
  }
  return (
    <View className="flex-row flex-wrap gap-2">
      {achievements.map((item) => (
        <View
          key={item.id}
          className="flex-row items-center gap-1.5 rounded-full px-3 py-1.5"
          style={{ backgroundColor: colors.achievementWatchSoft }}
          testID={`earned-achievement-${item.id}`}
        >
          <Ionicons
            name={achievementIconName(item.kind)}
            size={14}
            color={colors.achievementWatch}
          />
          <Text className="text-subhead font-medium text-foreground">
            {item.work
              ? t("{{name}}（{{title}}）", {
                  name: achievementName(t, item),
                  title: item.work.title,
                })
              : achievementName(t, item)}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function WatchHistoryBody({
  summary,
}: {
  summary: PublicProfile["watchSummary"];
}) {
  const { t } = useTranslation();
  const stats = summary
    ? [
        { label: t("視聴済み"), count: summary.watchedCount },
        { label: t("視聴中"), count: summary.watchingCount },
        { label: t("見たい"), count: summary.wannaWatchCount },
      ]
    : [];
  if (!stats.some((s) => s.count > 0)) {
    return <EmptyText>{t("まだ視聴の記録がありません")}</EmptyText>;
  }
  return (
    <View className="flex-row gap-2" testID="watch-history-stats">
      {stats.map((s) => (
        <View
          key={s.label}
          className="flex-1 items-center rounded-control border border-border bg-surface py-3"
        >
          <Text className="text-title font-bold text-foreground">
            {s.count}
          </Text>
          <Text className="mt-0.5 text-caption text-muted">{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function OshiBody({
  favorites,
}: {
  favorites: NonNullable<PublicProfile["favorites"]>;
}) {
  const { t } = useTranslation();
  if (favorites.count === 0) {
    return <EmptyText>{t("まだ推しの作品がありません")}</EmptyText>;
  }
  return (
    <View className="gap-2" testID="oshi-summary">
      <Text className="text-body text-secondary">
        {t("推し {{count}} 作品", { count: favorites.count })}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {favorites.titles.map((title) => (
          <View
            key={title}
            className="rounded-full bg-purple-100 px-3 py-1 dark:bg-purple-900"
          >
            <Text className="text-sm text-purple-700 dark:text-purple-300">
              {title}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
