import { useMemo, useRef, useState, type RefObject } from "react";
import type { TFunction } from "i18next";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useAnimeList,
  usePrefetchSeasonWorks,
  useSortedAnimeList,
} from "@mobile/features/works/useAnimeList";
import type {
  AnimeTitle,
  SortKey,
  SortOrder,
} from "@mobile/features/works/useAnimeList";
import { AnnictSoftGate } from "@mobile/features/annict/components/AnnictSoftGate";
import {
  isAnnictRateLimitedError,
  isAnnictTokenError,
  useAnnictConnection,
  useAnnictTokenErrorPrompt,
} from "@mobile/features/annict";
import { Input, Text } from "@mobile/components/ui";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { CardPressableAction } from "@mobile/components/ui/card-pressable";
import { LibraryOptionSheet } from "@mobile/features/library/components/LibraryOptionSheet";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { AnimeListSkeleton } from "./AnimeListSkeleton";
import { AnimeListFilterSheet } from "./AnimeListFilterSheet";
import { AnimeWorkDetailSheet } from "./AnimeWorkDetailSheet";
import type { WorkDetailSheetTarget } from "./AnimeWorkDetailSheet";
import {
  AddToWorkListButton,
  AddToWorkListSheet,
} from "@mobile/features/work-lists/components";
import { FavoriteButton } from "@mobile/features/favorites/components/FavoriteButton";
import { SeasonFilter } from "./SeasonFilter";
import { trackEvent } from "@mobile/lib/events";
import {
  getPosterGridColumns,
  useResponsiveLayout,
} from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { radius } from "@mobile/lib/theme/radius";
import { useWatchHistoryIndex } from "@mobile/features/watch-history/useWatchHistory";
import { useWorkStatus } from "@mobile/features/watch-history/useWorkStatus";
import {
  WatchStatusPill,
  type WatchStatusPillPhase,
} from "@mobile/features/watch-history/components/WatchStatusPill";
import { WatchStatusPicker } from "@mobile/features/watch-history/components/status-picker";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";
import {
  useWatchedStampTrigger,
  WatchedStampOverlay,
} from "@mobile/features/watch-history/components/watched-stamp";
import {
  GRID_GAP,
  adjacentSeasonParams,
  currentSeason,
  formatSeasonLabel,
  formatWorkSeason,
  getAnimeListLayout,
  parseSeasonFilterParam,
  toSeasonParam,
  type SeasonFilterKey,
} from "@mobile/components/anime-list/animeListUtils";
import {
  ANIME_LIST_DEFAULT_SORT_KEY,
  ANIME_LIST_DEFAULT_SORT_ORDER,
  ANIME_LIST_SORT_DEFAULT_ORDER,
  NO_ANIME_LIST_FILTERS,
  animeListFilterCount,
  collectAnimeGenres,
  filterAnimeList,
  isAnimeListFilterActive,
  type AnimeListFilters,
} from "@mobile/features/works/animeListSortFilter";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

const SORT_OPTIONS: readonly { key: SortKey; label: TranslationKey }[] = [
  { key: "watchersCount", label: "人気順" },
  { key: "year", label: "年度順" },
  { key: "title", label: "タイトル順" },
];

const SORT_KEY_LABEL: Record<SortKey, TranslationKey> = {
  watchersCount: "人気順",
  year: "年度順",
  title: "タイトル順",
};

function useAnimeListSort() {
  const [sortKey, setSortKey] = useState<SortKey>(ANIME_LIST_DEFAULT_SORT_KEY);
  const [sortOrder, setSortOrder] = useState<SortOrder>(
    ANIME_LIST_DEFAULT_SORT_ORDER,
  );
  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortOrder(ANIME_LIST_SORT_DEFAULT_ORDER[key]);
  }
  return { sortKey, sortOrder, toggleSort };
}

function useSeasonFilterState(initialSeason: string | undefined) {
  const [initialFilter] = useState(() => parseSeasonFilterParam(initialSeason));
  const [filterYear, setFilterYear] = useState(
    () => initialFilter?.year ?? currentSeason().year,
  );
  const [filterSeason, setFilterSeason] = useState<SeasonFilterKey>(
    () => initialFilter?.key ?? currentSeason().key,
  );
  return {
    filterYear,
    filterSeason,
    setSeason: (year: number, season: SeasonFilterKey) => {
      setFilterYear(year);
      setFilterSeason(season);
    },
  };
}

function workCountText(
  t: TFunction,
  {
    loading,
    filterActive,
    visible,
    total,
    hasNextPage,
  }: {
    loading: boolean;
    filterActive: boolean;
    visible: number;
    total: number;
    hasNextPage: boolean;
  },
): string {
  if (loading) return t("読み込み中...");
  if (filterActive) {
    return t("{{visible}} / {{total}} 作品", { visible, total });
  }
  if (hasNextPage) {
    return t("{{count}} 作品以上", { count: visible });
  }
  return t("{{count}} 作品", { count: visible });
}

function listDisplayState(
  list: ReturnType<typeof useAnimeList>,
  visibleCount: number,
) {
  const fetchingNew =
    list.isLoading || (list.isPlaceholderData && list.isFetching);
  return {
    showLoading: list.canBrowseWorks && fetchingNew,
    hideForError: list.isError && visibleCount === 0,
  };
}

function watchStatusPillPhase({
  hasData,
  isError,
  isLoading,
}: {
  hasData: boolean;
  isError: boolean;
  isLoading: boolean;
}): WatchStatusPillPhase {
  if (hasData) return "ready";
  if (isError) return "error";
  return isLoading ? "loading" : "ready";
}

export function AnimeListContent({
  favoriteIds,
  toggleFavorite,
  isToggling,
  initialQuery,
  initialSeason,
  externalQuery,
}: {
  favoriteIds: Set<number>;
  toggleFavorite: (annictWorkId: number) => void;
  isToggling: boolean;
  initialQuery?: string | undefined;
  initialSeason?: string | undefined;
  externalQuery?: string | undefined;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const responsive = useResponsiveLayout();
  const isPosterGrid = responsive.showSidebar;
  const mobileLayout = getAnimeListLayout(width);
  const posterNumColumns = getPosterGridColumns(
    responsive.breakpoint,
    responsive.contentWidth,
  );
  const posterGap = responsive.isDesktop ? 20 : 14;
  const posterCardWidth = isPosterGrid
    ? Math.floor(
        (responsive.contentWidth - posterGap * (posterNumColumns - 1)) /
          posterNumColumns,
      )
    : mobileLayout.cardWidth;
  const posterHeight = Math.round(posterCardWidth * 1.4);
  const layout = isPosterGrid
    ? {
        contentWidth: responsive.contentWidth,
        cardWidth: posterCardWidth,
        numColumns: posterNumColumns,
        isWide: true,
      }
    : mobileLayout;
  const { contentWidth, cardWidth, numColumns, isWide } = layout;
  const isGrid = numColumns > 1;
  const gridGap = isPosterGrid ? posterGap : GRID_GAP;
  const [localQuery, setLocalQuery] = useState(initialQuery ?? "");
  const query = externalQuery !== undefined ? externalQuery : localQuery;
  const setQuery = setLocalQuery;
  const sort = useAnimeListSort();
  const [filters, setFilters] = useState<AnimeListFilters>(
    NO_ANIME_LIST_FILTERS,
  );
  const [activeSheet, setActiveSheet] = useState<
    "filter" | "season" | "sort" | null
  >(null);
  const seasonFilter = useSeasonFilterState(initialSeason);
  const { filterYear, filterSeason } = seasonFilter;
  const filterActive = isAnimeListFilterActive(filters);

  const list = useAnimeList(query, toSeasonParam(filterYear, filterSeason), {
    fetchAllPages: filterActive || activeSheet === "filter",
  });
  const { data, isFetching, refetch, canBrowseWorks } = list;
  const allWorks = data ?? [];

  usePrefetchSeasonWorks(
    adjacentSeasonParams(filterYear, filterSeason),
    list.isSeason && !isFetching,
  );

  const [refreshing, setRefreshing] = useState(false);
  const [selectedWork, setSelectedWork] = useState<AnimeTitle | null>(null);
  const [listTarget, setListTarget] = useState<AnimeTitle | null>(null);
  const sorted = useSortedAnimeList(
    filterAnimeList(allWorks, filters),
    sort.sortKey,
    sort.sortOrder,
  );
  const {
    data: watchHistoryIndex,
    dataUpdatedAt: watchStateUpdatedAt,
    isError: isWatchHistoryIndexError,
    isLoading: isWatchHistoryIndexLoading,
    refetch: refetchWatchHistoryIndex,
  } = useWatchHistoryIndex();
  const {
    isConnected: isAnnictConnected,
    isLoading: isAnnictConnectionLoading,
  } = useAnnictConnection();
  const watchStatePhase = watchStatusPillPhase({
    hasData: watchHistoryIndex !== undefined,
    isError: isWatchHistoryIndexError,
    isLoading: isWatchHistoryIndexLoading || isAnnictConnectionLoading,
  });
  const promptAnnictTokenError = useAnnictTokenErrorPrompt("anime_list");
  const watchStateByWorkId = useMemo(
    () =>
      new Map<number, WatchState>(
        (watchHistoryIndex?.items ?? []).map((h) => [h.annictWorkId, h.state]),
      ),
    [watchHistoryIndex],
  );

  async function onRefresh() {
    // refetch は react-query の enabled を無視して手動実行されるため、作品情報を
    // 使えない状態で pull-to-refresh すると 401 で無駄な失敗になる。enabled と同じ
    // 条件でのみ再取得する。検索語が空でも今期アニメを取りに行くので hasQuery は問わない。
    if (!canBrowseWorks) return;
    setRefreshing(true);
    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await refetch().finally(() => setRefreshing(false));
  }

  function handleEndReached() {
    if (
      list.hasNextPage &&
      !list.isFetchingNextPage &&
      !list.isFetchNextPageError
    ) {
      void list.fetchNextPage();
    }
  }

  const { showLoading, hideForError } = listDisplayState(list, sorted.length);
  const visibleData = showLoading || hideForError ? [] : sorted;
  const seasonLabel = formatSeasonLabel(filterYear, filterSeason, t);

  const renderItem = ({ item, index }: { item: AnimeTitle; index: number }) => (
    <AnimeRow
      item={item}
      isGrid={isGrid}
      isPosterGrid={isPosterGrid}
      cardWidth={cardWidth}
      posterHeight={posterHeight}
      isFirst={index === 0}
      isLast={index === visibleData.length - 1}
      watchState={watchStateByWorkId.get(item.annictWorkId) ?? null}
      watchStateKnown={watchHistoryIndex !== undefined}
      watchStateUpdatedAt={watchStateUpdatedAt}
      watchStatePhase={watchStatePhase}
      onRetryWatchState={() => void refetchWatchHistoryIndex()}
      isAnnictConnected={isAnnictConnected}
      isAnnictConnectionLoading={isAnnictConnectionLoading}
      onWatchStatusTokenError={promptAnnictTokenError}
      isFavorite={favoriteIds.has(item.annictWorkId)}
      favoriteDisabled={isToggling}
      onOpen={setSelectedWork}
      onAddToList={setListTarget}
      onToggleFavorite={toggleFavorite}
    />
  );

  return (
    <View className="flex-1 bg-background">
      <FlatList
        testID="anime-list"
        key={`anime-list-${isPosterGrid ? "poster" : "row"}-${numColumns}`}
        data={visibleData}
        numColumns={numColumns}
        keyExtractor={(item) => String(item.annictWorkId)}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingHorizontal: isGrid ? 0 : 16,
          paddingTop: isPosterGrid ? 8 : isWide ? 20 : 8,
          // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
          paddingBottom: insets.bottom + 32,
          ...(isGrid ? { alignItems: "center" as const } : null),
        }}
        columnWrapperStyle={
          isGrid
            ? {
                width: contentWidth,
                gap: gridGap,
                justifyContent: "flex-start",
                marginBottom: isPosterGrid ? 24 : GRID_GAP,
              }
            : undefined
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent=<AnimeListHeader
          contentWidth={isGrid ? contentWidth : undefined}
          hideSearchInput={externalQuery !== undefined}
          inlineFilterRow={isPosterGrid}
          query={query}
          onChangeQuery={setQuery}
          countLabel={workCountText(t, {
            loading: showLoading,
            filterActive,
            visible: sorted.length,
            total: allWorks.length,
            hasNextPage: list.hasNextPage,
          })}
          seasonLabel={seasonLabel}
          onOpenSeason={() => setActiveSheet("season")}
          sort={sort}
          onOpenSort={() => setActiveSheet("sort")}
          filterCount={animeListFilterCount(filters)}
          onOpenFilter={() => setActiveSheet("filter")}
        />
        renderItem={renderItem}
        ListFooterComponent=<AnimeListFooter
          isFetchingNextPage={list.isFetchingNextPage}
          isFetchNextPageError={list.isFetchNextPageError}
          onRetry={() => void list.fetchNextPage()}
        />
        ListEmptyComponent=<AnimeListEmpty
          layout={layout}
          list={list}
          hasQuery={query.trim().length > 0}
          showLoading={showLoading}
          hideForError={hideForError}
          filteredOutAll={filterActive && allWorks.length > 0}
          seasonLabel={seasonLabel}
        />
      />
      <AnimeListSheets
        selectedWork={selectedWork}
        onCloseDetail={() => setSelectedWork(null)}
        listTarget={listTarget}
        onCloseListTarget={() => setListTarget(null)}
        favoriteIds={favoriteIds}
        isTogglingFavorite={isToggling}
        onToggleFavorite={toggleFavorite}
        activeSheet={activeSheet}
        onCloseSheet={() => setActiveSheet(null)}
        seasonFilter={seasonFilter}
        sort={sort}
        allWorks={allWorks}
        filters={filters}
        onChangeFilters={setFilters}
      />
    </View>
  );
}

function AnimeListFooter({
  isFetchingNextPage,
  isFetchNextPageError,
  onRetry,
}: {
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  if (isFetchingNextPage) {
    return (
      <View className="items-center py-4" testID="anime-list-loading-more">
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }
  if (isFetchNextPageError) {
    return (
      <View className="items-center py-4">
        <TouchableOpacity
          className="rounded-control border border-border bg-surface px-4 py-2"
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={t("次のページを読み込む")}
          testID="anime-list-retry-more"
        >
          <Text variant="subhead" tone="primary" className="font-medium">
            {t("さらに読み込む")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  return null;
}

function AnimeListSheets({
  selectedWork,
  onCloseDetail,
  listTarget,
  onCloseListTarget,
  favoriteIds,
  isTogglingFavorite,
  onToggleFavorite,
  activeSheet,
  onCloseSheet,
  seasonFilter,
  sort,
  allWorks,
  filters,
  onChangeFilters,
}: {
  selectedWork: AnimeTitle | null;
  onCloseDetail: () => void;
  listTarget: AnimeTitle | null;
  onCloseListTarget: () => void;
  favoriteIds: Set<number>;
  isTogglingFavorite: boolean;
  onToggleFavorite: (annictWorkId: number) => void;
  activeSheet: "filter" | "season" | "sort" | null;
  onCloseSheet: () => void;
  seasonFilter: ReturnType<typeof useSeasonFilterState>;
  sort: ReturnType<typeof useAnimeListSort>;
  allWorks: AnimeTitle[];
  filters: AnimeListFilters;
  onChangeFilters: (next: AnimeListFilters) => void;
}) {
  const router = useRouter();
  const openCharacterTierList = (work: WorkDetailSheetTarget) => {
    trackEvent("character_tier_open");
    router.push({
      pathname: "/tier-list",
      params: {
        kind: "character",
        workId: String(work.annictWorkId),
        workTitle: work.title,
      },
    });
  };

  return (
    <>
      <AnimeWorkDetailSheet
        work={selectedWork}
        onClose={onCloseDetail}
        isFavorite={
          selectedWork != null && favoriteIds.has(selectedWork.annictWorkId)
        }
        isTogglingFavorite={isTogglingFavorite}
        onToggleFavorite={() => {
          if (selectedWork) onToggleFavorite(selectedWork.annictWorkId);
        }}
        onOpenCharacterTierList={openCharacterTierList}
      />
      <AddToWorkListSheet
        work={
          listTarget
            ? {
                annictWorkId: listTarget.annictWorkId,
                title: listTarget.title,
              }
            : null
        }
        onClose={onCloseListTarget}
      />
      {activeSheet === "season" ? (
        <SeasonPickerSheet
          year={seasonFilter.filterYear}
          season={seasonFilter.filterSeason}
          onChange={seasonFilter.setSeason}
          onClose={onCloseSheet}
        />
      ) : null}
      {activeSheet === "sort" ? (
        <AnimeSortSheet
          sortKey={sort.sortKey}
          sortOrder={sort.sortOrder}
          onSelect={(key) => {
            sort.toggleSort(key);
            onCloseSheet();
          }}
          onClose={onCloseSheet}
        />
      ) : null}
      {activeSheet === "filter" ? (
        <AnimeListFilterSheet
          genreOptions={collectAnimeGenres(
            allWorks,
            filters.media,
            filters.genres,
          )}
          filters={filters}
          onChange={onChangeFilters}
          onClose={onCloseSheet}
        />
      ) : null}
    </>
  );
}

function animeRowAccessibilityLabel(
  t: TFunction,
  title: string,
  state: WatchState | null,
): string {
  return state
    ? t("{{title}}（{{state}}）の詳細を開く", {
        title,
        state: t(WATCH_STATUS_LABELS[state]),
      })
    : t("{{title}}の詳細を開く", { title });
}

function AnimePosterCardBody({
  item,
  cardWidth,
  posterHeight,
  broadcastSeason,
  watchState,
  watchStatePhase,
  isSaving,
  onRetryWatchState,
  isFavorite,
  favoriteDisabled,
  cardPressed,
  pillAnchorRef,
  watchedStampTrigger,
  onWatchedStampDone,
  onPressIn,
  onPressOut,
  onOpen,
  onOpenStatusPicker,
  onAddToList,
  onToggleFavorite,
}: {
  item: AnimeTitle;
  cardWidth: number;
  posterHeight: number;
  broadcastSeason: string;
  watchState: WatchState | null;
  watchStatePhase: WatchStatusPillPhase;
  isSaving: boolean;
  onRetryWatchState: () => void;
  isFavorite: boolean;
  favoriteDisabled: boolean;
  cardPressed: boolean;
  pillAnchorRef: RefObject<ViewInstance | null>;
  watchedStampTrigger: number;
  onWatchedStampDone: () => void;
  onPressIn: () => void;
  onPressOut: () => void;
  onOpen: () => void;
  onOpenStatusPicker: () => void;
  onAddToList: () => void;
  onToggleFavorite: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ width: cardWidth }}>
      <View className="relative overflow-hidden rounded-media">
        <Pressable
          testID={`anime-item-${item.annictWorkId}`}
          onPress={onOpen}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          accessibilityRole="button"
          accessibilityLabel={animeRowAccessibilityLabel(
            t,
            item.title,
            watchState,
          )}
          style={cardPressed ? rowStyles.pressed : undefined}
        >
          <WorkThumbnail
            uri={item.hostedImageUrl}
            title={item.title}
            width={cardWidth}
            height={posterHeight}
            radius={radius.media}
          />
        </Pressable>

        <View
          pointerEvents="box-none"
          className="absolute right-1.5 top-1.5 flex-row gap-1"
        >
          <CardPressableAction>
            <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-translucent shadow-floating">
              <AddToWorkListButton
                onPress={onAddToList}
                title={item.title}
                style={rowStyles.posterIconButton}
                testID={`anime-item-add-to-list-${item.annictWorkId}`}
              />
            </View>
          </CardPressableAction>
          <CardPressableAction>
            <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-translucent shadow-floating">
              <FavoriteButton
                isFavorite={isFavorite}
                disabled={favoriteDisabled}
                onPress={onToggleFavorite}
                title={item.title}
              />
            </View>
          </CardPressableAction>
        </View>

        <View
          pointerEvents="box-none"
          className="absolute bottom-2 left-2"
          testID={`anime-item-status-row-${item.annictWorkId}`}
        >
          <CardPressableAction>
            <View ref={pillAnchorRef} collapsable={false}>
              <WatchStatusPill
                state={watchState}
                title={item.title}
                disabled={isSaving}
                onImage
                phase={watchStatePhase}
                onPress={onOpenStatusPicker}
                onRetry={onRetryWatchState}
                testID={`anime-item-status-${item.annictWorkId}`}
              />
            </View>
          </CardPressableAction>
        </View>

        {watchedStampTrigger > 0 ? (
          <WatchedStampOverlay
            key={watchedStampTrigger}
            onDone={onWatchedStampDone}
            testID={`anime-item-watched-stamp-${item.annictWorkId}`}
          />
        ) : null}
      </View>

      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}の詳細を開く", { title: item.title })}
        className="mt-2 gap-0.5"
      >
        <Text variant="subhead" className="font-semibold" numberOfLines={2}>
          {item.title}
        </Text>
        {broadcastSeason ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {broadcastSeason}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

function AnimeListRowBody({
  item,
  isGrid,
  cardWidth,
  containerClassName,
  broadcastSeason,
  watchState,
  watchStatePhase,
  isSaving,
  onRetryWatchState,
  isFavorite,
  favoriteDisabled,
  cardPressed,
  pillAnchorRef,
  watchedStampTrigger,
  onWatchedStampDone,
  onPressIn,
  onPressOut,
  onOpen,
  onOpenStatusPicker,
  onAddToList,
  onToggleFavorite,
}: {
  item: AnimeTitle;
  isGrid: boolean;
  cardWidth: number;
  containerClassName: string;
  broadcastSeason: string;
  watchState: WatchState | null;
  watchStatePhase: WatchStatusPillPhase;
  isSaving: boolean;
  onRetryWatchState: () => void;
  isFavorite: boolean;
  favoriteDisabled: boolean;
  cardPressed: boolean;
  pillAnchorRef: RefObject<ViewInstance | null>;
  watchedStampTrigger: number;
  onWatchedStampDone: () => void;
  onPressIn: () => void;
  onPressOut: () => void;
  onOpen: () => void;
  onOpenStatusPicker: () => void;
  onAddToList: () => void;
  onToggleFavorite: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={isGrid ? { width: cardWidth } : undefined}>
      <View className={containerClassName}>
        {/* カード全体のボタンをコンテンツと兄弟にすると、本文内のピルも
            VoiceOver で個別にフォーカスできる。 */}
        <Pressable
          style={StyleSheet.absoluteFill}
          testID={`anime-item-${item.annictWorkId}`}
          onPress={onOpen}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          accessibilityRole="button"
          accessibilityLabel={animeRowAccessibilityLabel(
            t,
            item.title,
            watchState,
          )}
        />
        <View
          pointerEvents="box-none"
          className="flex-row items-center gap-3 px-3.5 py-2.5"
          style={cardPressed ? rowStyles.pressed : undefined}
        >
          <View pointerEvents="none">
            <WorkThumbnail
              uri={item.hostedImageUrl}
              title={item.title}
              width={48}
              height={68}
              radius={8}
            />
          </View>
          <View pointerEvents="box-none" className="min-w-0 flex-1 gap-1">
            <Text pointerEvents="none" variant="subtitle" numberOfLines={2}>
              {item.title}
            </Text>
            <View
              pointerEvents="box-none"
              className="min-h-6 flex-row items-center gap-2"
              testID={`anime-item-status-row-${item.annictWorkId}`}
            >
              <CardPressableAction>
                <View ref={pillAnchorRef} collapsable={false}>
                  <WatchStatusPill
                    state={watchState}
                    title={item.title}
                    disabled={isSaving}
                    phase={watchStatePhase}
                    onPress={onOpenStatusPicker}
                    onRetry={onRetryWatchState}
                    testID={`anime-item-status-${item.annictWorkId}`}
                  />
                </View>
              </CardPressableAction>
              {broadcastSeason ? (
                <Text
                  pointerEvents="none"
                  variant="caption"
                  tone="muted"
                  className="shrink"
                  numberOfLines={1}
                >
                  {broadcastSeason}
                </Text>
              ) : null}
            </View>
          </View>
          <CardPressableAction style={rowStyles.actions}>
            <AddToWorkListButton
              onPress={onAddToList}
              title={item.title}
              testID={`anime-item-add-to-list-${item.annictWorkId}`}
            />
            <FavoriteButton
              isFavorite={isFavorite}
              disabled={favoriteDisabled}
              onPress={onToggleFavorite}
              title={item.title}
            />
          </CardPressableAction>
        </View>
        {watchedStampTrigger > 0 ? (
          <WatchedStampOverlay
            key={watchedStampTrigger}
            onDone={onWatchedStampDone}
            testID={`anime-item-watched-stamp-${item.annictWorkId}`}
          />
        ) : null}
      </View>
    </View>
  );
}

function AnimeRow({
  item,
  isGrid,
  isPosterGrid,
  cardWidth,
  posterHeight,
  isFirst,
  isLast,
  watchState,
  watchStateKnown,
  watchStateUpdatedAt,
  watchStatePhase,
  onRetryWatchState,
  isAnnictConnected,
  isAnnictConnectionLoading,
  onWatchStatusTokenError,
  isFavorite,
  favoriteDisabled,
  onOpen,
  onAddToList,
  onToggleFavorite,
}: {
  item: AnimeTitle;
  isGrid: boolean;
  isPosterGrid: boolean;
  cardWidth: number;
  posterHeight: number;
  isFirst: boolean;
  isLast: boolean;
  watchState: WatchState | null;
  watchStateKnown: boolean;
  watchStateUpdatedAt: number;
  watchStatePhase: WatchStatusPillPhase;
  onRetryWatchState: () => void;
  isAnnictConnected: boolean;
  isAnnictConnectionLoading: boolean;
  onWatchStatusTokenError: (error: unknown) => boolean;
  isFavorite: boolean;
  favoriteDisabled: boolean;
  onOpen: (item: AnimeTitle) => void;
  onAddToList: (item: AnimeTitle) => void;
  onToggleFavorite: (annictWorkId: number) => void;
}) {
  const { t } = useTranslation();
  const status = useWorkStatus({
    workId: item.annictWorkId,
    serverState: watchState,
    serverStateKnown: watchStateKnown,
    serverStateUpdatedAt: watchStateUpdatedAt,
    onTokenError: onWatchStatusTokenError,
  });
  const watchedStamp = useWatchedStampTrigger({
    currentState: status.currentState,
    feedback: status.feedback,
    resetKey: item.annictWorkId,
  });
  const pillAnchorRef = useRef<ViewInstance>(null);
  const openDetailsAfterPickerClose = useRef(false);
  const [pickerMounted, setPickerMounted] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [gateMounted, setGateMounted] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [cardPressed, setCardPressed] = useState(false);
  const broadcastSeason = formatWorkSeason(item, t);

  function openStatusPicker() {
    if (isAnnictConnectionLoading) return;
    if (!isAnnictConnected) {
      setGateMounted(true);
      setGateOpen(true);
      return;
    }
    openDetailsAfterPickerClose.current = false;
    setPickerMounted(true);
    setPickerOpen((open) => !open);
  }

  function closeStatusPicker() {
    setPickerOpen(false);
  }

  function handlePickerClosed() {
    if (!openDetailsAfterPickerClose.current) return;
    openDetailsAfterPickerClose.current = false;
    onOpen(item);
  }

  function selectStatus(state: WatchState) {
    watchedStamp.markStatusSelection(state, status.currentState);
    closeStatusPicker();
    status.changeStatus(state);
  }

  function clearStatus() {
    watchedStamp.markStatusSelection(null, status.currentState);
    closeStatusPicker();
    status.changeStatus(null);
  }

  function openDetails() {
    openDetailsAfterPickerClose.current = true;
    closeStatusPicker();
  }

  const containerClassName = isGrid
    ? "overflow-hidden rounded-card border border-border bg-surface"
    : [
        "overflow-hidden border-x border-border bg-surface",
        isFirst ? "rounded-t-sheet border-t" : "",
        isLast ? "rounded-b-sheet border-b" : "border-b border-border-muted",
      ]
        .filter(Boolean)
        .join(" ");

  return (
    <>
      {isPosterGrid ? (
        <AnimePosterCardBody
          item={item}
          cardWidth={cardWidth}
          posterHeight={posterHeight}
          broadcastSeason={broadcastSeason}
          watchState={status.currentState}
          watchStatePhase={status.currentStateKnown ? "ready" : watchStatePhase}
          isSaving={status.isSaving}
          onRetryWatchState={onRetryWatchState}
          isFavorite={isFavorite}
          favoriteDisabled={favoriteDisabled}
          cardPressed={cardPressed}
          pillAnchorRef={pillAnchorRef}
          watchedStampTrigger={watchedStamp.trigger}
          onWatchedStampDone={watchedStamp.complete}
          onPressIn={() => setCardPressed(true)}
          onPressOut={() => setCardPressed(false)}
          onOpen={() => onOpen(item)}
          onOpenStatusPicker={openStatusPicker}
          onAddToList={() => onAddToList(item)}
          onToggleFavorite={() => onToggleFavorite(item.annictWorkId)}
        />
      ) : (
        <AnimeListRowBody
          item={item}
          isGrid={isGrid}
          cardWidth={cardWidth}
          containerClassName={containerClassName}
          broadcastSeason={broadcastSeason}
          watchState={status.currentState}
          watchStatePhase={status.currentStateKnown ? "ready" : watchStatePhase}
          isSaving={status.isSaving}
          onRetryWatchState={onRetryWatchState}
          isFavorite={isFavorite}
          favoriteDisabled={favoriteDisabled}
          cardPressed={cardPressed}
          pillAnchorRef={pillAnchorRef}
          watchedStampTrigger={watchedStamp.trigger}
          onWatchedStampDone={watchedStamp.complete}
          onPressIn={() => setCardPressed(true)}
          onPressOut={() => setCardPressed(false)}
          onOpen={() => onOpen(item)}
          onOpenStatusPicker={openStatusPicker}
          onAddToList={() => onAddToList(item)}
          onToggleFavorite={() => onToggleFavorite(item.annictWorkId)}
        />
      )}
      {pickerMounted ? (
        <WatchStatusPicker
          visible={pickerOpen}
          anchorRef={pillAnchorRef}
          work={item}
          currentState={status.currentState}
          onClose={closeStatusPicker}
          onClosed={handlePickerClosed}
          onSelect={selectStatus}
          onClear={clearStatus}
          onOpenDetails={openDetails}
          testID={`anime-status-picker-${item.annictWorkId}`}
        />
      ) : null}
      {gateMounted ? (
        <BottomSheet
          visible={gateOpen}
          onClose={() => setGateOpen(false)}
          scrimAccessibilityLabel={t("Annict 連携の案内を閉じる")}
          closeButtonAccessibilityLabel={t("Annict 連携の案内を閉じる")}
          testID={`anime-status-gate-sheet-${item.annictWorkId}`}
        >
          <View className="gap-4 px-5 pt-5 pb-8">
            <Text variant="subtitle">{item.title}</Text>
            <AnnictSoftGate
              variant="compact"
              description="視聴ステータスの変更には Annict との連携が必要です。連携すると視聴記録を残せます。"
              surface="anime_list"
              testID={`anime-status-soft-gate-${item.annictWorkId}`}
            />
          </View>
        </BottomSheet>
      ) : null}
    </>
  );
}

function AnimeSearchBar({
  query,
  onChangeQuery,
}: {
  query: string;
  onChangeQuery: (next: string) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <View className="h-11 flex-row items-center gap-2 rounded-control bg-surface-muted px-3">
      <Ionicons name="search" size={18} color={colors.textMuted} />
      <Input
        className="min-w-0 flex-1 border-0 bg-transparent px-0 py-0 text-subtitle text-foreground"
        placeholder={t("タイトル・よみがな・英語名で検索")}
        value={query}
        onChangeText={onChangeQuery}
        testID="search-input"
        accessibilityLabel={t("アニメ検索")}
      />
      {query ? (
        <TouchableOpacity
          className="h-7 w-7 items-center justify-center rounded-full bg-surface-strong"
          onPress={() => onChangeQuery("")}
          accessibilityRole="button"
          accessibilityLabel={t("検索語をクリア")}
        >
          <Ionicons name="close" size={15} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function AnimeFilterChips({
  hasQuery,
  seasonLabel,
  onOpenSeason,
  sort,
  onOpenSort,
  filterCount,
  onOpenFilter,
}: {
  hasQuery: boolean;
  seasonLabel: string;
  onOpenSeason: () => void;
  sort: ReturnType<typeof useAnimeListSort>;
  onOpenSort: () => void;
  filterCount: number;
  onOpenFilter: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const filterActive = filterCount > 0;
  const sortLabel = t(SORT_KEY_LABEL[sort.sortKey]);
  const sortDirectionLabel = sort.sortOrder === "asc" ? t("昇順") : t("降順");

  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {!hasQuery ? (
        <TouchableOpacity
          className="h-[34px] flex-row items-center gap-1 rounded-pill bg-foreground px-3"
          onPress={onOpenSeason}
          accessibilityRole="button"
          accessibilityLabel={t("シーズンを選択（現在：{{season}}）", {
            season: seasonLabel,
          })}
          testID="anime-season-button"
        >
          <Text variant="label" className="text-on-foreground">
            {seasonLabel}
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.onForeground} />
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        className="h-[34px] flex-row items-center gap-1 rounded-pill border border-border bg-surface px-3"
        onPress={onOpenSort}
        accessibilityRole="button"
        accessibilityLabel={t("並べ替え（現在：{{label}} {{order}}）", {
          label: sortLabel,
          order: sortDirectionLabel,
        })}
        testID="anime-sort-button"
      >
        <Text variant="label">{sortLabel}</Text>
        <Ionicons name="swap-vertical" size={14} color={colors.textSecondary} />
      </TouchableOpacity>

      <TouchableOpacity
        className={`h-[34px] flex-row items-center gap-1 rounded-pill px-3 ${
          filterActive ? "bg-foreground" : "border border-border bg-surface"
        }`}
        onPress={onOpenFilter}
        accessibilityRole="button"
        accessibilityLabel={
          filterActive
            ? t("メディア・ジャンルで絞り込む（{{count}}件適用中）", {
                count: filterCount,
              })
            : t("メディア・ジャンルで絞り込む")
        }
        testID="anime-filter-button"
      >
        <Text
          variant="label"
          className={filterActive ? "text-on-foreground" : undefined}
        >
          {filterActive
            ? t("絞り込み({{count}})", { count: filterCount })
            : t("絞り込み")}
        </Text>
        <Ionicons
          name="options-outline"
          size={14}
          color={filterActive ? colors.onForeground : colors.textSecondary}
        />
      </TouchableOpacity>
    </View>
  );
}

function AnimeTierLink({ hasQuery }: { hasQuery: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  return (
    <Pressable
      className="flex-row items-center gap-1"
      hitSlop={8}
      onPress={() => router.push("/tier-lists")}
      accessibilityRole="button"
      accessibilityLabel={t("Tier 表を作る")}
      testID="open-tier-list"
    >
      <Ionicons name="trophy-outline" size={14} color={colors.primary} />
      <Text variant="label" tone="primary" className="font-medium">
        {hasQuery ? t("Tier 表") : t("今期の Tier 表")}
      </Text>
    </Pressable>
  );
}

function AnimeListHeader({
  contentWidth,
  hideSearchInput,
  inlineFilterRow,
  query,
  onChangeQuery,
  countLabel,
  seasonLabel,
  onOpenSeason,
  sort,
  onOpenSort,
  filterCount,
  onOpenFilter,
}: {
  contentWidth: number | undefined;
  hideSearchInput: boolean;
  inlineFilterRow: boolean;
  query: string;
  onChangeQuery: (next: string) => void;
  countLabel: string;
  seasonLabel: string;
  onOpenSeason: () => void;
  sort: ReturnType<typeof useAnimeListSort>;
  onOpenSort: () => void;
  filterCount: number;
  onOpenFilter: () => void;
}) {
  const hasQuery = query.trim().length > 0;

  return (
    <View
      className={inlineFilterRow ? "gap-3 pb-4" : "gap-3 pb-3"}
      style={
        contentWidth !== undefined
          ? { width: contentWidth, alignSelf: "center" }
          : undefined
      }
    >
      {!hideSearchInput ? (
        <AnimeSearchBar query={query} onChangeQuery={onChangeQuery} />
      ) : null}

      {inlineFilterRow ? (
        <View className="flex-row flex-wrap items-center justify-between gap-3">
          <AnimeFilterChips
            hasQuery={hasQuery}
            seasonLabel={seasonLabel}
            onOpenSeason={onOpenSeason}
            sort={sort}
            onOpenSort={onOpenSort}
            filterCount={filterCount}
            onOpenFilter={onOpenFilter}
          />
          <View className="flex-row items-center gap-4">
            <Text variant="subhead" tone="muted" testID="anime-list-count">
              {countLabel}
            </Text>
            <AnimeTierLink hasQuery={hasQuery} />
          </View>
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, flexShrink: 0 }}
            contentContainerStyle={{ gap: 8 }}
          >
            <AnimeFilterChips
              hasQuery={hasQuery}
              seasonLabel={seasonLabel}
              onOpenSeason={onOpenSeason}
              sort={sort}
              onOpenSort={onOpenSort}
              filterCount={filterCount}
              onOpenFilter={onOpenFilter}
            />
          </ScrollView>

          <View className="flex-row items-center justify-between pt-0.5">
            <Text variant="subhead" tone="muted" testID="anime-list-count">
              {countLabel}
            </Text>
            <AnimeTierLink hasQuery={hasQuery} />
          </View>
        </>
      )}
    </View>
  );
}

function SeasonPickerSheet({
  year,
  season,
  onChange,
  onClose,
}: {
  year: number;
  season: SeasonFilterKey;
  onChange: (year: number, season: SeasonFilterKey) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <BottomSheet
      visible
      onClose={onClose}
      scrimAccessibilityLabel={t("シーズン選択を閉じる")}
      closeButtonAccessibilityLabel={t("シーズン選択を閉じる")}
      testID="anime-season-sheet"
    >
      <View className="gap-4 px-5 pt-4 pb-8">
        <Text variant="headline">{t("シーズンを選ぶ")}</Text>
        <SeasonFilter
          year={year}
          season={season}
          allowAllYear
          onChange={onChange}
        />
        <TouchableOpacity
          className="items-center rounded-control bg-primary py-3"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("閉じる")}
        >
          <Text variant="label" tone="onPrimary">
            {t("完了")}
          </Text>
        </TouchableOpacity>
      </View>
    </BottomSheet>
  );
}

function AnimeSortSheet({
  sortKey,
  sortOrder,
  onSelect,
  onClose,
}: {
  sortKey: SortKey;
  sortOrder: SortOrder;
  onSelect: (key: SortKey) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const orderLabel = sortOrder === "asc" ? t("昇順") : t("降順");
  return (
    <LibraryOptionSheet
      title={t("並べ替え")}
      closeAccessibilityLabel={t("並べ替えを閉じる")}
      testID="anime-sort-sheet"
      selectedValue={sortKey}
      footerNote={t("「人気」は Annict の視聴者数順です")}
      options={SORT_OPTIONS.map((option) => ({
        key: option.key,
        value: option.key,
        label: t(option.label),
        activeSubtitle: orderLabel,
        accessibilityLabel:
          sortKey === option.key
            ? t("{{label}}（{{order}}）", {
                label: t(option.label),
                order: orderLabel,
              })
            : t(option.label),
        testID: `anime-sort-option-${option.key}`,
      }))}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}

function AnimeListEmpty({
  layout,
  list,
  hasQuery,
  showLoading,
  hideForError,
  filteredOutAll,
  seasonLabel,
}: {
  layout: ReturnType<typeof getAnimeListLayout>;
  list: ReturnType<typeof useAnimeList>;
  hasQuery: boolean;
  showLoading: boolean;
  hideForError: boolean;
  filteredOutAll: boolean;
  seasonLabel: string;
}) {
  const { t } = useTranslation();
  const skeleton = (
    <AnimeListSkeleton
      cardWidth={layout.cardWidth}
      contentWidth={layout.contentWidth}
      numColumns={layout.numColumns}
    />
  );
  if (list.isAccessLoading) return skeleton;
  if (
    !list.canBrowseWorks ||
    (hideForError && isAnnictTokenError(list.error))
  ) {
    return (
      <AnnictSoftGate
        description="作品検索には Annict との連携が必要です。連携すると作品を探して名刺に残せます。"
        surface="anime_list"
        testID="anime-list-soft-gate"
      />
    );
  }
  if (showLoading) return skeleton;
  if (list.isError) {
    return (
      <AnimeListError
        rateLimited={isAnnictRateLimitedError(list.error)}
        onRetry={() => void list.refetch()}
      />
    );
  }
  if (filteredOutAll) {
    return (
      <EmptyMessage
        title={t("絞り込み条件に一致する作品がありません")}
        copy={t("絞り込みを変えるか、リセットしてみてください。")}
      />
    );
  }
  if (!hasQuery) {
    return (
      <EmptyMessage
        title={t("{{season}}の作品が見つかりません", { season: seasonLabel })}
        copy={t("別の年・シーズンを選ぶか、タイトルで検索してみてください。")}
      />
    );
  }
  return (
    <EmptyMessage
      title={t("見つかりませんでした")}
      copy={t("タイトル、よみがな、英語名を少し変えて探してみてください。")}
    />
  );
}

function AnimeListError({
  rateLimited,
  onRetry,
}: {
  rateLimited: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <View className="items-center justify-center px-8 py-14">
      <View className="h-14 w-14 items-center justify-center rounded-card border border-danger-border bg-danger-soft">
        <Ionicons
          name="cloud-offline-outline"
          size={24}
          color={colors.danger}
        />
      </View>
      <Text variant="headline" className="mt-4 text-center">
        {t("検索に失敗しました")}
      </Text>
      <Text variant="subhead" tone="muted" className="mt-2 text-center">
        {rateLimited
          ? t(
              "作品情報の取得が混み合っています。しばらく待ってからお試しください。",
            )
          : t("通信状態を確認して、もう一度お試しください。")}
      </Text>
      <TouchableOpacity
        className="mt-5 flex-row items-center gap-2 rounded-control bg-primary px-5 py-3"
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("作品検索を再試行")}
      >
        <Ionicons name="refresh" size={17} color={colors.onPrimary} />
        <Text variant="label" tone="onPrimary">
          {t("再試行")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function EmptyMessage({ title, copy }: { title: string; copy: string }) {
  const colors = useThemeColors();
  return (
    <View className="items-center justify-center px-8 py-14">
      <View className="h-14 w-14 items-center justify-center rounded-card border border-border bg-surface">
        <Ionicons
          name="search-outline"
          size={24}
          color={colors.textSecondary}
        />
      </View>
      <Text variant="headline" className="mt-4 text-center">
        {title}
      </Text>
      <Text variant="subhead" tone="muted" className="mt-2 text-center">
        {copy}
      </Text>
    </View>
  );
}

const rowStyles = StyleSheet.create({
  pressed: { opacity: 0.72 },
  actions: { flexDirection: "row", alignItems: "center", gap: 4 },
  posterIconButton: { width: 32, height: 32 },
});
