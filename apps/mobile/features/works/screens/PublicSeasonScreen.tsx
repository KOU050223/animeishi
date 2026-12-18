import { useState } from "react";
import {
  FlatList,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CardPressable } from "@mobile/components/ui/card-pressable";
import {
  formatSeasonLabel,
  getAnimeListLayout,
  parseSeasonFilterParam,
  toSeasonParam,
  type SeasonFilterKey,
} from "@mobile/components/anime-list/animeListUtils";
import {
  ANIME_LIST_SORT_DEFAULT_ORDER,
  sortAnimeList,
  type AnimeListSortOrder,
} from "@mobile/features/works/animeListSortFilter";
import {
  usePublicSeasonWorks,
  type PublicSeasonInitialWorks,
} from "@mobile/features/works/usePublicSeasonWorks";
import { useOpenWorkDetail } from "@mobile/features/works/workDetailContext";
import type { PublicSeasonWorksResponse } from "@mobile/lib/queries/works";
import { AnimeListSkeleton } from "@mobile/features/works/components/AnimeListSkeleton";
import { AnimePoster } from "@mobile/features/works/components/AnimePoster";
import { SeasonFilter } from "@mobile/features/works/components/SeasonFilter";
import { SortButton } from "@mobile/features/works/components/SortButton";
import {
  useAnimeListPalette,
  useAnimeListStyles,
} from "@mobile/features/works/components/animeListStyles";

type PublicSeasonWork = PublicSeasonWorksResponse["works"][number];

/** 公開画面ではログイン前提の「年度」順は出さず、人気順とタイトル順だけにする */
type PublicSortKey = "watchersCount" | "title";

export type PublicSeasonScreenParams = { season?: string };

export type PublicSeasonInitialData = PublicSeasonInitialWorks & {
  season: string;
};

export function PublicSeasonScreen({
  params,
  initialData,
}: {
  params: PublicSeasonScreenParams;
  initialData?: PublicSeasonInitialData | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const layout = getAnimeListLayout(width);
  const styles = useAnimeListStyles();
  const openWork = useOpenWorkDetail();

  const parsed = parseSeasonFilterParam(params.season);
  const [sortKey, setSortKey] = useState<PublicSortKey>("watchersCount");
  const [sortOrder, setSortOrder] = useState<AnimeListSortOrder>(
    ANIME_LIST_SORT_DEFAULT_ORDER.watchersCount,
  );

  if (!parsed) {
    return (
      <>
        <Stack.Screen options={{ title: t("シーズンの作品") }} />
        <EmptyMessage
          title={t("シーズンが見つかりません")}
          copy={t("リンクが正しいか確認してください。")}
        />
      </>
    );
  }

  const seasonLabel = formatSeasonLabel(parsed.year, parsed.key, t);

  function selectSeason(year: number, key: SeasonFilterKey) {
    // 戻り先（サインイン後の復帰）が今のシーズンを指すよう、URL も書き換える
    router.setParams({ season: toSeasonParam(year, key) });
  }

  function toggleSort(key: PublicSortKey) {
    if (key === sortKey) {
      setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortOrder(ANIME_LIST_SORT_DEFAULT_ORDER[key]);
  }

  const seasonParam = toSeasonParam(parsed.year, parsed.key);
  const initialForSeason =
    initialData && initialData.season === seasonParam
      ? { works: initialData.works, fetchedAt: initialData.fetchedAt }
      : undefined;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: seasonLabel }} />
      <PublicSeasonList
        season={seasonParam}
        seasonLabel={seasonLabel}
        initial={initialForSeason}
        sortKey={sortKey}
        sortOrder={sortOrder}
        layout={layout}
        bottomInset={insets.bottom}
        header={
          <View style={[styles.header, { width: layout.contentWidth }]}>
            <View
              style={[styles.sortGroup, layout.isWide && styles.sortGroupWide]}
            >
              <SortButton
                label={t("人気")}
                icon="flame-outline"
                active={sortKey === "watchersCount"}
                order={sortKey === "watchersCount" ? sortOrder : null}
                onPress={() => toggleSort("watchersCount")}
              />
              <SortButton
                label={t("タイトル")}
                icon="text-outline"
                active={sortKey === "title"}
                order={sortKey === "title" ? sortOrder : null}
                onPress={() => toggleSort("title")}
              />
            </View>
            <Text style={styles.noteText}>
              {t("「人気」は Annict の視聴者数順です")}
            </Text>
            <SeasonFilter
              year={parsed.year}
              season={parsed.key}
              allowAllYear
              onChange={selectSeason}
            />
          </View>
        }
        onOpenWork={(work) =>
          openWork({
            annictWorkId: work.annictWorkId,
            title: work.title,
            titleEn: work.titleEn,
            seasonYear: work.seasonYear,
            seasonName: work.seasonName,
            hostedImageUrl: work.hostedImageUrl,
          })
        }
      />
    </View>
  );
}

function PublicSeasonList({
  season,
  seasonLabel,
  initial,
  sortKey,
  sortOrder,
  layout,
  bottomInset,
  header,
  onOpenWork,
}: {
  season: string;
  seasonLabel: string;
  initial?: PublicSeasonInitialWorks | undefined;
  sortKey: PublicSortKey;
  sortOrder: AnimeListSortOrder;
  layout: ReturnType<typeof getAnimeListLayout>;
  bottomInset: number;
  header: React.ReactElement;
  onOpenWork: (work: PublicSeasonWork) => void;
}) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  const list = usePublicSeasonWorks(season, initial);
  const loading = list.isLoading || (list.isPlaceholderData && list.isFetching);
  const works = loading
    ? []
    : sortAnimeList(list.works ?? [], sortKey, sortOrder);
  const { contentWidth, cardWidth, numColumns, isWide } = layout;
  const showError = list.isError && works.length === 0;

  return (
    <FlatList
      key={`public-season-${numColumns}`}
      data={showError ? [] : works}
      numColumns={numColumns}
      // ビルド時データがある Web SSG では全作品を初期 HTML に出力する
      initialNumToRender={
        initial !== undefined && works.length > 0 ? works.length : undefined
      }
      keyExtractor={(item) => String(item.annictWorkId)}
      contentContainerStyle={[
        styles.listContent,
        {
          alignItems: isWide ? "center" : "flex-start",
          paddingHorizontal: isWide ? 0 : 18,
          paddingTop: isWide ? 26 : 12,
          paddingBottom: bottomInset + 28,
        },
      ]}
      columnWrapperStyle={
        numColumns > 1
          ? [styles.columnWrapper, { width: contentWidth }]
          : undefined
      }
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View>
          {header}
          <Text
            style={[styles.resultText, { width: contentWidth }]}
            testID="public-season-summary"
          >
            {loading
              ? t("{{season}}を読み込んでいます", { season: seasonLabel })
              : t("{{season}}・{{countText}}", {
                  season: seasonLabel,
                  countText: t("全{{count}}件", { count: works.length }),
                })}
          </Text>
        </View>
      }
      renderItem={({ item }) => (
        <PublicAnimeCard
          item={item}
          cardWidth={cardWidth}
          onOpen={onOpenWork}
        />
      )}
      ListEmptyComponent={
        loading ? (
          <AnimeListSkeleton
            cardWidth={cardWidth}
            contentWidth={contentWidth}
            numColumns={numColumns}
          />
        ) : showError ? (
          <PublicSeasonError onRetry={() => void list.refetch()} />
        ) : (
          <EmptyMessage
            title={t("{{season}}の作品が見つかりません", {
              season: seasonLabel,
            })}
            copy={t("別の年・シーズンを選んでみてください。")}
          />
        )
      }
    />
  );
}

function PublicAnimeCard({
  item,
  cardWidth,
  onOpen,
}: {
  item: PublicSeasonWork;
  cardWidth: number;
  onOpen: (item: PublicSeasonWork) => void;
}) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  return (
    <CardPressable
      style={[styles.card, { width: cardWidth }]}
      testID={`public-season-item-${item.annictWorkId}`}
      onPress={() => onOpen(item)}
      accessibilityLabel={t("{{title}}の詳細を開く", { title: item.title })}
    >
      <AnimePoster uri={item.hostedImageUrl} title={item.title} />
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
      </View>
    </CardPressable>
  );
}

function PublicSeasonError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  const palette = useAnimeListPalette();
  return (
    <View style={styles.emptyState} testID="public-season-error">
      <View style={[styles.stateIcon, styles.errorIcon]}>
        <Ionicons
          name="cloud-offline-outline"
          size={24}
          color={palette.errorIcon}
        />
      </View>
      <Text style={styles.emptyTitle}>{t("作品を読み込めませんでした")}</Text>
      <Text style={styles.emptyCopy}>
        {t("通信状態を確認して、もう一度お試しください。")}
      </Text>
      <TouchableOpacity
        style={styles.primaryButton}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("再試行")}
        testID="public-season-retry"
      >
        <Ionicons name="refresh" size={17} color={palette.primaryButtonText} />
        <Text style={styles.primaryButtonText}>{t("再試行")}</Text>
      </TouchableOpacity>
    </View>
  );
}

function EmptyMessage({ title, copy }: { title: string; copy: string }) {
  const styles = useAnimeListStyles();
  const palette = useAnimeListPalette();
  return (
    <View style={styles.emptyState}>
      <View style={styles.stateIcon}>
        <Ionicons name="search-outline" size={24} color={palette.stateIcon} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyCopy}>{copy}</Text>
    </View>
  );
}
