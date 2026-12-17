import {
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BackButton, Text } from "@mobile/components/ui";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import {
  achievementDescription,
  achievementIconName,
  achievementName,
} from "@mobile/features/achievements/definitions";
import {
  achievementProgressRatio,
  selectNearlyEarnedAchievements,
} from "@mobile/features/achievements/achievementProgress";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import type {
  Achievement,
  AchievementKind,
} from "@mobile/features/achievements/types";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors, type ThemeColors } from "@mobile/lib/theme";
import type { TFunction } from "i18next";

const KIND_ORDER: AchievementKind[] = [
  "watch_count",
  "record_streak",
  "season_completion",
];

function kindSectionTitle(t: TFunction, kind: AchievementKind) {
  switch (kind) {
    case "watch_count":
      return t("視聴数");
    case "record_streak":
      return t("連続記録");
    case "season_completion":
      return t("今期完走");
  }
}

function kindAccentColors(
  colors: ThemeColors,
  kind: AchievementKind,
): { main: string; soft: string } {
  switch (kind) {
    case "watch_count":
      return {
        main: colors.achievementWatch,
        soft: colors.achievementWatchSoft,
      };
    case "record_streak":
      return {
        main: colors.achievementSocial,
        soft: colors.achievementSocialSoft,
      };
    case "season_completion":
      return {
        main: colors.achievementCreate,
        soft: colors.achievementCreateSoft,
      };
  }
}

function badgeShortLabel(t: TFunction, achievement: Achievement): string {
  if (achievement.kind === "season_completion") return t("完走");
  if (achievement.threshold == null) return "";
  if (achievement.kind === "record_streak") {
    return t("{{count}} 週", { count: achievement.threshold });
  }
  return String(achievement.threshold);
}

export function AchievementsScreen() {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useAchievements();
  const { showSidebar, isDesktop } = useResponsiveLayout();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  const items = data?.achievements ?? [];

  return (
    <SafeAreaView
      className={`flex-1 ${showSidebar ? "bg-background" : "bg-background-muted"}`}
    >
      <Stack.Screen
        options={{
          title: t("実績"),
          headerShown: !showSidebar,
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton onPress={handleBack} accessibilityLabel={t("戻る")} />
          ),
        }}
      />
      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primaryText} />
        </View>
      ) : isError ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text tone="danger" className="mb-4 text-center">
            {t("実績の取得に失敗しました")}
          </Text>
          <TouchableOpacity
            className="rounded-control bg-primary px-6 py-3"
            onPress={() => refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("実績を再取得")}
          >
            <Text variant="label" tone="onPrimary">
              {t("再試行")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : showSidebar ? (
        <AchievementsDesktopView items={items} isDesktop={isDesktop} />
      ) : (
        <ScrollView contentContainerClassName="pb-12">
          <Text variant="caption" tone="muted" className="mx-4 mb-2 mt-4">
            {t(
              "記録を続けるとバッジが増えます。獲得したバッジは名刺に置けます。",
            )}
          </Text>
          {KIND_ORDER.map((kind) => {
            const section = items.filter((a) => a.kind === kind);
            if (section.length === 0) return null;
            return (
              <View key={kind} className="mt-4">
                <Text variant="label" tone="secondary" className="mx-4 mb-2">
                  {kindSectionTitle(t, kind)}
                </Text>
                <View className="mx-4 overflow-hidden rounded-card border border-border bg-surface">
                  {section.map((a, i) => (
                    <AchievementRow
                      key={a.id}
                      achievement={a}
                      isLast={i === section.length - 1}
                    />
                  ))}
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function AchievementsDesktopView({
  items,
  isDesktop,
}: {
  items: readonly Achievement[];
  isDesktop: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const totalCount = items.length;
  const earnedCount = items.filter((a) => a.earned).length;
  const overallRatio = totalCount > 0 ? earnedCount / totalCount : 0;
  const nearlyEarned = selectNearlyEarnedAchievements(items, 3);

  const summaryCard = (
    <View
      className="gap-3 rounded-card border border-border bg-surface p-4"
      testID="achievements-summary-card"
    >
      <View className="flex-row items-baseline gap-1.5">
        <Text variant="largeTitle">{earnedCount}</Text>
        <Text variant="body" tone="muted">
          {t("/ {{total}} 獲得", { total: totalCount })}
        </Text>
      </View>
      <View className="h-1.5 overflow-hidden rounded-pill bg-border">
        <View
          className="h-full rounded-pill bg-primary"
          style={{ width: `${Math.round(overallRatio * 100)}%` }}
        />
      </View>
      <View className="gap-2 pt-1">
        {KIND_ORDER.map((kind) => {
          const section = items.filter((a) => a.kind === kind);
          if (section.length === 0) return null;
          const sectionEarned = section.filter((a) => a.earned).length;
          const accent = kindAccentColors(colors, kind);
          return (
            <View
              key={kind}
              className="flex-row items-center justify-between gap-2"
            >
              <View className="flex-row items-center gap-2">
                <View
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: accent.main }}
                />
                <Text variant="subhead" tone="secondary">
                  {kindSectionTitle(t, kind)}
                </Text>
              </View>
              <Text variant="subhead" tone="muted">
                {`${sectionEarned} / ${section.length}`}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );

  const nearlyEarnedCard =
    nearlyEarned.length > 0 ? (
      <View
        className="gap-3.5 rounded-card border border-border bg-surface p-4"
        testID="achievements-nearly-earned"
      >
        <Text variant="headline">{t("もうすぐ取れる")}</Text>
        <View className="gap-3">
          {nearlyEarned.map((achievement) => {
            const accent = kindAccentColors(colors, achievement.kind);
            const ratio = achievementProgressRatio(achievement);
            return (
              <View
                key={achievement.id}
                className="flex-row items-center gap-3"
                testID={`achievements-nearly-earned-${achievement.id}`}
              >
                <View
                  className="h-9 w-9 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: accent.soft }}
                >
                  <Ionicons
                    name={achievementIconName(achievement.kind)}
                    size={18}
                    color={accent.main}
                  />
                </View>
                <View className="min-w-0 flex-1 gap-1.5">
                  <View className="flex-row items-baseline justify-between gap-2">
                    <Text
                      variant="subhead"
                      className="min-w-0 flex-1 font-semibold"
                      numberOfLines={1}
                    >
                      {achievementName(t, achievement)}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {`${achievement.progress.current} / ${achievement.progress.target}`}
                    </Text>
                  </View>
                  <View className="h-1.5 overflow-hidden rounded-pill bg-surface-muted">
                    <View
                      className="h-full rounded-pill"
                      style={{
                        width: `${Math.round(ratio * 100)}%`,
                        backgroundColor: accent.main,
                      }}
                    />
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    ) : null;

  const categoriesColumn = (
    <View className="min-w-0 flex-1 gap-4">
      {KIND_ORDER.map((kind) => {
        const section = items.filter((a) => a.kind === kind);
        if (section.length === 0) return null;
        const sectionEarned = section.filter((a) => a.earned).length;
        return (
          <View
            key={kind}
            className="gap-4 rounded-card border border-border bg-surface p-5"
            testID={`achievements-category-${kind}`}
          >
            <View className="flex-row items-baseline justify-between gap-2">
              <Text variant="headline">{kindSectionTitle(t, kind)}</Text>
              <Text variant="subhead" tone="muted">
                {`${sectionEarned} / ${section.length}`}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-x-4 gap-y-5">
              {section.map((achievement) => (
                <AchievementBadgeTile
                  key={achievement.id}
                  achievement={achievement}
                />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <ScrollView contentContainerClassName="pb-12">
      <PcPageContainer className={isDesktop ? "gap-6 pt-8" : "gap-6 pt-6"}>
        <PcPageHeader
          title={t("実績")}
          breadcrumb={{
            label: t("名刺"),
            onPress: () => router.navigate("/(tabs)/card"),
          }}
        />
        {isDesktop ? (
          <View className="flex-row items-start gap-6">
            {categoriesColumn}
            <View className="w-[280px] shrink-0 gap-4">
              {summaryCard}
              {nearlyEarnedCard}
            </View>
          </View>
        ) : (
          <View className="gap-4">
            {summaryCard}
            {nearlyEarnedCard}
            {categoriesColumn}
          </View>
        )}
      </PcPageContainer>
    </ScrollView>
  );
}

function AchievementBadgeEmblem({
  achievement,
  accent,
  hasProgress,
  shortLabel,
}: {
  achievement: Achievement;
  accent: { main: string; soft: string };
  hasProgress: boolean;
  shortLabel: string;
}) {
  const colors = useThemeColors();
  const showIcon = achievement.earned || hasProgress;
  const borderColor = achievement.earned
    ? accent.main
    : hasProgress
      ? accent.soft
      : colors.border;

  return (
    <View
      className="relative h-16 w-16 items-center justify-center rounded-full"
      style={{
        backgroundColor: achievement.earned ? accent.soft : colors.surfaceMuted,
        borderWidth: 2,
        borderColor,
      }}
    >
      {showIcon ? (
        <Ionicons
          name={achievementIconName(achievement.kind)}
          size={26}
          color={achievement.earned ? accent.main : colors.textFaint}
        />
      ) : (
        <Text variant="title" tone="muted">
          ?
        </Text>
      )}
      {showIcon && shortLabel ? (
        <View
          className="absolute -bottom-1 rounded-pill px-2 py-0.5"
          style={{
            backgroundColor: achievement.earned
              ? accent.main
              : colors.surfaceStrong,
          }}
        >
          <Text
            variant="micro"
            style={{
              color: achievement.earned
                ? colors.onAchievement
                : colors.textSecondary,
            }}
          >
            {shortLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function achievementSubLabel(
  t: TFunction,
  achievement: Achievement,
): string | null {
  if (achievement.earned) {
    return achievement.work ? achievement.work.title : t("獲得済み");
  }
  if (!achievement.available) return t("未連携");
  if (achievement.progress.target != null) {
    return `${achievement.progress.current} / ${achievement.progress.target}`;
  }
  return null;
}

function AchievementBadgeTile({ achievement }: { achievement: Achievement }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const name = achievementName(t, achievement);
  const accent = kindAccentColors(colors, achievement.kind);
  const hasProgress =
    !achievement.earned && achievementProgressRatio(achievement) > 0;
  const subLabel = achievementSubLabel(t, achievement);

  return (
    <View
      className="w-[92px] items-center"
      accessible
      accessibilityLabel={[
        name,
        achievement.earned ? t("獲得済み") : t("未獲得"),
        achievement.progress.target != null
          ? `${achievement.progress.current}/${achievement.progress.target}`
          : null,
      ]
        .filter(Boolean)
        .join("、")}
      testID={`achievement-badge-${achievement.id}`}
    >
      <AchievementBadgeEmblem
        achievement={achievement}
        accent={accent}
        hasProgress={hasProgress}
        shortLabel={badgeShortLabel(t, achievement)}
      />
      <Text
        variant="caption"
        tone={achievement.earned ? "default" : "muted"}
        className="mt-2.5 text-center font-semibold"
        numberOfLines={2}
      >
        {name}
      </Text>
      {subLabel ? (
        <Text variant="caption2" tone="muted" className="mt-0.5 text-center">
          {subLabel}
        </Text>
      ) : null}
    </View>
  );
}

function AchievementRow({
  achievement,
  isLast,
}: {
  achievement: Achievement;
  isLast: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const name = achievementName(t, achievement);
  const accent = kindAccentColors(colors, achievement.kind);

  return (
    <View
      className={`flex-row items-center gap-3 px-4 py-3${
        isLast ? "" : " border-b border-border-muted"
      }`}
      accessible
      accessibilityLabel={[
        name,
        achievement.earned ? t("獲得済み") : t("未獲得"),
        achievement.progress.target != null
          ? `${achievement.progress.current}/${achievement.progress.target}`
          : null,
      ]
        .filter(Boolean)
        .join("、")}
    >
      <View
        className="h-11 w-11 items-center justify-center rounded-full"
        style={{
          backgroundColor: achievement.earned
            ? accent.soft
            : colors.surfaceMuted,
        }}
      >
        <Ionicons
          name={achievementIconName(achievement.kind)}
          size={22}
          color={achievement.earned ? accent.main : colors.textFaint}
        />
      </View>
      <View className="flex-1">
        <Text variant="label" tone={achievement.earned ? "default" : "muted"}>
          {name}
        </Text>
        <Text variant="caption" tone="muted">
          {achievementDescription(t, achievement.kind)}
        </Text>
        {achievement.work ? (
          <Text
            variant="caption"
            tone="muted"
            className="mt-0.5"
            numberOfLines={1}
          >
            {achievement.work.title}
          </Text>
        ) : null}
        {!achievement.available ? (
          <Text variant="caption" tone="muted" className="mt-0.5">
            {t("Annict と連携すると判定できます")}
          </Text>
        ) : null}
      </View>
      {achievement.progress.target != null ? (
        <Text variant="label" tone={achievement.earned ? "primary" : "muted"}>
          {achievement.progress.current}/{achievement.progress.target}
        </Text>
      ) : achievement.earned ? (
        <Ionicons name="checkmark-circle" size={20} color={colors.success} />
      ) : null}
    </View>
  );
}
