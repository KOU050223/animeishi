import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { FlatList, Text, TouchableOpacity, View } from "react-native";
import { CurrentSeasonConnectCard } from "@mobile/features/annict/components/CurrentSeasonConnectCard";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { currentSeason } from "@mobile/components/anime-list/animeListUtils";
import type { SeasonKey } from "@mobile/components/anime-list/animeListUtils";
import { useAnnictConnection } from "@mobile/features/annict";
import { filterWatchingBySeason } from "@mobile/features/watch-history/currentSeasonWatching";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import { Skeleton, SkeletonGroup } from "@mobile/components/ui/Skeleton";
import { useWatchHistory } from "@mobile/features/watch-history/useWatchHistory";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";

const SEASON_I18N_KEYS: Record<SeasonKey, TranslationKey> = {
  winter: "冬",
  spring: "春",
  summer: "夏",
  autumn: "秋",
};

export function CurrentSeasonWatchingRail() {
  const { t } = useTranslation();
  const { isConnected, isLoading: isConnectionLoading } = useAnnictConnection();
  const { data, isLoading, isError, refetch } = useWatchHistory();
  // 未連携だとクエリ自体が無効化されているが、refetch は enabled を無視して
  // 投げるので、401 になるだけのリクエストを飛ばさないよう連携時だけに絞る。
  useRefetchOnRefocus(() => {
    if (isConnected) void refetch();
  });

  const { year, key } = currentSeason();
  const works = filterWatchingBySeason(data ?? [], `${year}-${key}`);
  const seasonLabel = t("{{year}}年{{season}}", {
    year,
    season: t(SEASON_I18N_KEYS[key]),
  });

  return (
    <View className="mt-6" testID="home-current-season">
      <Text className="mb-1 text-base font-semibold text-foreground">
        {t("今期視聴中")}
      </Text>
      <Text className="mb-2 text-xs text-muted">
        {t("{{season}}アニメのうち「視聴中」", { season: seasonLabel })}
      </Text>
      <WatchingRailBody
        isConnectionLoading={isConnectionLoading}
        isConnected={isConnected}
        isLoading={isLoading}
        isError={isError}
        works={works}
        seasonLabel={seasonLabel}
        onRetry={() => void refetch()}
      />
    </View>
  );
}

type WatchingWork = NonNullable<
  ReturnType<typeof useWatchHistory>["data"]
>[number];

function WatchingRailBody({
  isConnectionLoading,
  isConnected,
  isLoading,
  isError,
  works,
  seasonLabel,
  onRetry,
}: {
  isConnectionLoading: boolean;
  isConnected: boolean;
  isLoading: boolean;
  isError: boolean;
  works: WatchingWork[];
  seasonLabel: string;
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
  return (
    <FlatList
      horizontal
      data={works}
      keyExtractor={(work) => String(work.annictWorkId)}
      renderItem={({ item: work }) => (
        <WorkDetailPressable
          work={work}
          className="w-24"
          testID={`home-watching-work-${work.annictWorkId}`}
        >
          <WorkThumbnail
            uri={work.hostedImageUrl}
            title={work.title}
            width={96}
            height={136}
            radius={8}
          />
          <Text className="mt-1 text-xs text-secondary" numberOfLines={2}>
            {work.title}
          </Text>
        </WorkDetailPressable>
      )}
      ItemSeparatorComponent={() => <View className="w-3" />}
      showsHorizontalScrollIndicator={false}
      testID="home-current-season-rail"
    />
  );
}

function WatchingRailError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-3">
      <Text className="text-sm text-muted">
        {t("視聴履歴を取得できませんでした")}
      </Text>
      <TouchableOpacity
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("視聴履歴を再取得")}
      >
        <Text className="text-sm font-semibold text-primary-text">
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
    <View>
      <Text className="text-sm text-muted">
        {t("{{season}}アニメで「視聴中」の作品はありません", {
          season: seasonLabel,
        })}
      </Text>
      <Text className="mt-1 text-xs text-muted">
        {t(
          "過去のシーズンを含むすべての「視聴中」作品はライブラリの視聴履歴で確認できます",
        )}
      </Text>
      <TouchableOpacity
        className="mt-2 self-start"
        onPress={() => router.push("/(tabs)/library?section=history")}
        accessibilityRole="button"
        accessibilityLabel={t("ライブラリの視聴履歴を見る")}
        testID="home-current-season-library-link"
      >
        <Text className="text-sm font-semibold text-primary-text">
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
          <Skeleton className="h-[136px] w-24 rounded-lg" />
          <Skeleton className="mt-1 h-3 w-16 rounded" muted />
        </View>
      ))}
    </SkeletonGroup>
  );
}
