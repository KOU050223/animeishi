import { useMemo } from "react";
import { Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text } from "@mobile/components/ui";
import { useThemeColors } from "@mobile/lib/theme";
import { useAnalysis } from "@mobile/features/analysis/useAnalysis";
import type { WatchHistoryItem } from "@mobile/features/watch-history/useWatchHistory";
import { computeWatchHistorySummary } from "@mobile/features/watch-history/watchHistoryStats";

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export function WatchHistoryDesktopRail({
  histories,
  horizontal = false,
}: {
  histories: readonly WatchHistoryItem[];
  horizontal?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data: analysisData } = useAnalysis();
  const analysis = analysisData?.analysis ?? null;

  const summary = useMemo(
    () => computeWatchHistorySummary(histories),
    [histories],
  );
  const maxMonthCount = Math.max(...summary.monthlyCounts, 1);

  const noteText =
    analysis?.epithet?.trim() ||
    analysis?.summary?.trim() ||
    t("AI で詳しく分析する");

  const trendsCard = (
    <Pressable
      onPress={() => router.push("/analysis")}
      accessibilityRole="button"
      accessibilityLabel={t("AI 視聴傾向分析を開く")}
      testID="watch-history-analysis-card"
      className={`gap-3 rounded-card border border-border bg-surface p-4${
        horizontal ? " flex-1" : ""
      }`}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Ionicons name="bar-chart-outline" size={18} color={colors.primary} />
          <Text variant="headline">{t("あなたの視聴傾向")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.iconMuted} />
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1 rounded-control bg-surface-muted p-3">
          <Text variant="title" testID="watch-history-trends-total">
            {summary.totalCount}
          </Text>
          <Text variant="caption" tone="muted" className="mt-0.5">
            {t("記録した作品")}
          </Text>
        </View>
        <View className="flex-1 rounded-control bg-surface-muted p-3">
          <Text variant="title" testID="watch-history-trends-completion-rate">
            {summary.completionRate !== null
              ? `${summary.completionRate}%`
              : "—"}
          </Text>
          <Text variant="caption" tone="muted" className="mt-0.5">
            {t("完走率")}
          </Text>
        </View>
      </View>

      {summary.topGenres.length > 0 ? (
        <View className="gap-2.5">
          <Text variant="subhead" tone="secondary" className="font-semibold">
            {t("よく見るジャンル")}
          </Text>
          {summary.topGenres.map((item) => (
            <View key={item.genre} className="gap-1">
              <View className="flex-row items-baseline justify-between gap-2">
                <Text
                  variant="subhead"
                  className="min-w-0 flex-1"
                  numberOfLines={1}
                >
                  {item.genre}
                </Text>
                <Text variant="caption" tone="muted">
                  {`${item.percent}%`}
                </Text>
              </View>
              <View className="h-1.5 overflow-hidden rounded-pill bg-surface-muted">
                <View
                  className="h-full rounded-pill bg-primary"
                  style={{ width: `${Math.max(item.barPercent, 4)}%` }}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <Text variant="caption" tone="muted" numberOfLines={2}>
        {noteText}
      </Text>
    </Pressable>
  );

  const yearlyCard = (
    <View
      className={`gap-3 rounded-card border border-border bg-surface p-4${
        horizontal ? " flex-1" : ""
      }`}
      testID="watch-history-yearly-card"
    >
      <View className="flex-row items-baseline justify-between gap-2">
        <Text variant="subtitle">
          {t("{{year}} 年に見た作品", { year: summary.currentYear })}
        </Text>
        <Text
          variant="label"
          tone="primary"
          testID="watch-history-yearly-total"
        >
          {t("{{count}} 作品", { count: summary.yearlyTotal })}
        </Text>
      </View>

      <View
        className="h-16 flex-row items-end gap-1"
        accessibilityLabel={t("{{year}} 年の月別視聴数", {
          year: summary.currentYear,
        })}
      >
        {MONTHS.map((month) => {
          const count = summary.monthlyCounts[month - 1] ?? 0;
          const isCurrentMonth = month === summary.currentMonth;
          const heightPx =
            count === 0
              ? 4
              : Math.max(8, Math.round((count / maxMonthCount) * 64));
          return (
            <View
              key={`month-${month}`}
              className={`flex-1 rounded-t ${
                isCurrentMonth
                  ? "bg-primary"
                  : count > 0
                    ? "bg-primary-soft"
                    : "bg-surface-muted"
              }`}
              style={{ height: heightPx }}
            />
          );
        })}
      </View>

      <View className="flex-row items-center justify-between">
        <Text variant="caption2" tone="muted">
          {t("1月")}
        </Text>
        <Text variant="caption2" tone="muted">
          {t("6月")}
        </Text>
        <Text variant="caption2" tone="muted">
          {t("12月")}
        </Text>
      </View>
    </View>
  );

  if (horizontal) {
    return (
      <View
        className="flex-row items-stretch gap-4"
        testID="watch-history-rail"
      >
        {trendsCard}
        {yearlyCard}
      </View>
    );
  }

  return (
    <View className="w-[280px] shrink-0 gap-4" testID="watch-history-rail">
      {trendsCard}
      {yearlyCard}
    </View>
  );
}
