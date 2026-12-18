import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { CurrentSeasonConnectCard } from "@mobile/features/annict/components/CurrentSeasonConnectCard";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { currentSeason } from "@mobile/components/anime-list/animeListUtils";
import type { SeasonKey } from "@mobile/components/anime-list/animeListUtils";
import { useAnnictConnection } from "@mobile/features/annict";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import { Text } from "@mobile/components/ui";
import { Skeleton, SkeletonGroup } from "@mobile/components/ui/Skeleton";
import {
  useWatchHistoryIndex,
  useWatchHistoryPages,
  type WatchHistoryItem,
} from "@mobile/features/watch-history/useWatchHistory";
import {
  useSeasonWatchingProgress,
  type SeasonWatchingProgressItem,
} from "@mobile/features/watch-history/useSeasonWatchingProgress";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";
import { radius } from "@mobile/lib/theme/radius";

const SEASON_I18N_KEYS: Record<SeasonKey, TranslationKey> = {
  winter: "冬",
  spring: "春",
  summer: "夏",
  autumn: "秋",
};

export function CurrentSeasonWatchingRail({
  fullBleed = true,
  desktopLayout = false,
}: {
  fullBleed?: boolean;
  desktopLayout?: boolean;
} = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { isConnected, isLoading: isConnectionLoading } = useAnnictConnection();
  const { year, key } = currentSeason();
  const seasonCode = `${year}-${key}`;
  const indexQuery = useWatchHistoryIndex();
  const initialSyncPending =
    isConnected && indexQuery.data === undefined && indexQuery.isLoading;
  const pagesQuery = useWatchHistoryPages({
    states: ["WATCHING"],
    season: seasonCode,
    limit: 100,
    enabled: !initialSyncPending,
  });
  const works = pagesQuery.items;
  const isLoading =
    initialSyncPending || (pagesQuery.isLoading && !pagesQuery.hasData);
  const isError =
    (pagesQuery.isError && !pagesQuery.hasData) ||
    (indexQuery.isError && !indexQuery.data && !pagesQuery.hasData);
  const refetch = async () => {
    await indexQuery.refetch();
    await pagesQuery.refetch();
  };
  const { byWorkId: progressByWorkId, refetch: refetchProgress } =
    useSeasonWatchingProgress(seasonCode, works.length > 0);

  // 未連携だとクエリ自体が無効化されているが、refetch は enabled を無視して
  // 投げるので、401 になるだけのリクエストを飛ばさないよう連携時だけに絞る。
  useRefetchOnRefocus(() => {
    if (!isConnected) return;
    void refetch();
    if (works.length > 0) void refetchProgress();
  });

  const seasonLabel = t("{{year}}年{{season}}", {
    year,
    season: t(SEASON_I18N_KEYS[key]),
  });

  return (
    <View testID="home-current-season">
      <View className="mb-2.5 flex-row items-baseline justify-between">
        <Text variant="title" testID="home-current-season-heading">
          {t("今期視聴中")}
        </Text>
        <Pressable
          onPress={() => router.push("/(tabs)/library?section=history")}
          accessibilityRole="button"
          accessibilityLabel={t("今期視聴中をすべて見る")}
          hitSlop={8}
          testID="home-current-season-show-all"
        >
          <Text variant="body" tone="primary" className="font-medium">
            {t("すべて")}
          </Text>
        </Pressable>
      </View>
      <WatchingRailBody
        isConnectionLoading={isConnectionLoading}
        isConnected={isConnected}
        isLoading={isLoading}
        isError={isError}
        works={works}
        progressByWorkId={progressByWorkId}
        seasonLabel={seasonLabel}
        fullBleed={fullBleed}
        desktopLayout={desktopLayout}
        onRetry={() => void refetch()}
      />
    </View>
  );
}

type WatchingWork = WatchHistoryItem;

function WatchingRailBody({
  isConnectionLoading,
  isConnected,
  isLoading,
  isError,
  works,
  progressByWorkId,
  seasonLabel,
  fullBleed,
  desktopLayout,
  onRetry,
}: {
  isConnectionLoading: boolean;
  isConnected: boolean;
  isLoading: boolean;
  isError: boolean;
  works: WatchingWork[];
  progressByWorkId: ReadonlyMap<number, SeasonWatchingProgressItem>;
  seasonLabel: string;
  fullBleed: boolean;
  desktopLayout: boolean;
  onRetry: () => void;
}) {
  if (isConnectionLoading) return <WatchingRailSkeleton />;
  if (!isConnected) {
    return (
      <CurrentSeasonConnectCard
        description="Annict と連携すると、ここに今期視聴中の作品が並びます"
        connectLabel="Annict と連携する"
        surface="home_current_season"
      />
    );
  }
  if (isLoading) return <WatchingRailSkeleton />;
  if (isError) return <WatchingRailError onRetry={onRetry} />;
  if (works.length === 0)
    return <WatchingRailEmpty seasonLabel={seasonLabel} />;
  const posterWidth = desktopLayout ? 116 : 96;
  const posterHeight = desktopLayout ? 162 : 134;
  return (
    <FlatList
      horizontal
      data={works}
      keyExtractor={(work) => String(work.annictWorkId)}
      className={fullBleed ? "-mx-4" : ""}
      contentContainerStyle={fullBleed ? styles.railContent : undefined}
      renderItem={({ item: work }) => {
        const progress = progressByWorkId.get(work.annictWorkId);
        return (
          <WorkDetailPressable
            work={work}
            className={desktopLayout ? "w-[116px]" : "w-24"}
            testID={`home-watching-work-${work.annictWorkId}`}
          >
            <View className="relative overflow-hidden rounded-media">
              <WorkThumbnail
                uri={work.hostedImageUrl}
                title={work.title}
                width={posterWidth}
                height={posterHeight}
                radius={radius.media}
              />
              {progress && progress.episodesCount > 0 ? (
                <EpisodeProgressBar
                  workId={work.annictWorkId}
                  watched={progress.watchedEpisodesCount}
                  total={progress.episodesCount}
                />
              ) : null}
            </View>
            <Text
              variant="subhead"
              className="mt-2 font-semibold"
              numberOfLines={desktopLayout ? 2 : 3}
            >
              {work.title}
            </Text>
          </WorkDetailPressable>
        );
      }}
      ItemSeparatorComponent={() => (
        <View className={desktopLayout ? "w-4" : "w-3"} />
      )}
      showsHorizontalScrollIndicator={false}
      testID="home-current-season-rail"
    />
  );
}

function EpisodeProgressBar({
  workId,
  watched,
  total,
}: {
  workId: number;
  watched: number;
  total: number;
}) {
  const ratio = Math.max(0, Math.min(1, watched / total));
  const widthPercent = `${Math.round(ratio * 100)}%` as const;
  return (
    <View
      pointerEvents="none"
      className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-on-image-muted"
      accessibilityValue={{ min: 0, max: total, now: watched }}
      testID={`home-watching-progress-${workId}`}
    >
      <View
        className="h-full rounded-full bg-on-image"
        style={{ width: widthPercent }}
        testID={`home-watching-progress-fill-${workId}`}
      />
    </View>
  );
}

function WatchingRailError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center justify-between rounded-card border border-border bg-surface px-4 py-3">
      <Text variant="subhead" tone="muted">
        {t("視聴履歴を取得できませんでした")}
      </Text>
      <TouchableOpacity
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("視聴履歴を再取得")}
      >
        <Text variant="label" tone="primary">
          {t("再試行")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function WatchingRailEmpty({ seasonLabel }: { seasonLabel: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View className="rounded-card border border-border bg-surface p-4">
      <Text variant="label" tone="muted">
        {t("{{season}}アニメで「視聴中」の作品はありません", {
          season: seasonLabel,
        })}
      </Text>
      <Text variant="caption" tone="muted" className="mt-1">
        {t(
          "過去のシーズンを含むすべての「視聴中」作品はライブラリの視聴履歴で確認できます",
        )}
      </Text>
      <TouchableOpacity
        className="mt-2.5 self-start"
        onPress={() => router.push("/(tabs)/library?section=history")}
        accessibilityRole="button"
        accessibilityLabel={t("ライブラリの視聴履歴を見る")}
        testID="home-current-season-library-link"
      >
        <Text variant="label" tone="primary">
          {t("ライブラリの視聴履歴を見る")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function WatchingRailSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup
      accessibilityLabel={t("読み込み中")}
      className="flex-row gap-3"
      testID="current-season-skeleton"
    >
      {[0, 1, 2].map((i) => (
        <View key={i} className="w-24">
          <Skeleton className="h-[134px] w-24 rounded-media" />
          <Skeleton className="mt-2 h-3 w-16 rounded" muted />
        </View>
      ))}
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  railContent: {
    paddingHorizontal: 16,
  },
});
