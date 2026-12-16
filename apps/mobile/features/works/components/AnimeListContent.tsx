import { useMemo, useRef, useState, type ComponentProps } from "react";
import type { TFunction } from "i18next";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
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
import { Input } from "@mobile/components/ui";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { CardPressableAction } from "@mobile/components/ui/card-pressable";
import { AnimeListSkeleton } from "./AnimeListSkeleton";
import { AnimeListFilterSheet } from "./AnimeListFilterSheet";
import { AnimePoster } from "./AnimePoster";
import { AnimeWorkDetailSheet } from "./AnimeWorkDetailSheet";
import type { WorkDetailSheetTarget } from "./AnimeWorkDetailSheet";
import {
  AddToWorkListButton,
  AddToWorkListSheet,
} from "@mobile/features/work-lists/components";
import { FavoriteButton } from "@mobile/features/favorites/components/FavoriteButton";
import { SeasonFilter } from "./SeasonFilter";
import { SortButton } from "./SortButton";
import { trackEvent } from "@mobile/lib/events";
import { useWatchHistory } from "@mobile/features/watch-history/useWatchHistory";
import { useWorkStatus } from "@mobile/features/watch-history/useWorkStatus";
import { WatchStatusPill } from "@mobile/features/watch-history/components/WatchStatusPill";
import { WatchStatusPicker } from "@mobile/features/watch-history/components/status-picker";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";
import {
  useWatchedStampTrigger,
  WatchedStampOverlay,
} from "@mobile/features/watch-history/components/watched-stamp";
import { useAnimeListPalette, useAnimeListStyles } from "./animeListStyles";
import {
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

function resultCountText(
  t: TFunction,
  {
    hasQuery,
    filterActive,
    visible,
    total,
  }: {
    hasQuery: boolean;
    filterActive: boolean;
    visible: number;
    total: number;
  },
): string {
  if (filterActive) {
    return hasQuery
      ? t("{{visible}} / {{total}} 件", { visible, total })
      : t("{{visible}} / 全{{total}}件", { visible, total });
  }
  return hasQuery
    ? t("{{count}} 件", { count: visible })
    : t("全{{count}}件", { count: visible });
}

function resultSummaryText(
  t: TFunction,
  {
    query,
    seasonLabel,
    loading,
    count,
    countText,
  }: {
    query: string;
    seasonLabel: string;
    loading: boolean;
    count: number;
    countText: string;
  },
): string {
  const trimmed = query.trim();
  if (trimmed.length > 0) {
    return loading
      ? t("「{{query}}」を検索しています", { query: trimmed })
      : t("「{{query}}」の検索結果・{{countText}}", {
          query: trimmed,
          count,
          countText,
        });
  }
  return loading
    ? t("{{season}}を読み込んでいます", { season: seasonLabel })
    : t("{{season}}・{{countText}}", { season: seasonLabel, count, countText });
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

function listContentStyle(isWide: boolean, bottomInset: number) {
  return {
    alignItems: isWide ? ("center" as const) : ("flex-start" as const),
    paddingHorizontal: isWide ? 0 : 18,
    paddingTop: isWide ? 26 : 12,
    paddingBottom: bottomInset + 28,
  };
}

export function AnimeListContent({
  favoriteIds,
  toggleFavorite,
  isToggling,
  initialQuery,
  initialSeason,
}: {
  favoriteIds: Set<number>;
  toggleFavorite: (annictWorkId: number) => void;
  isToggling: boolean;
  initialQuery?: string | undefined;
  initialSeason?: string | undefined;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const styles = useAnimeListStyles();
  const { width } = useWindowDimensions();
  const layout = getAnimeListLayout(width);
  const { contentWidth, cardWidth, numColumns, isWide } = layout;
  const [query, setQuery] = useState(initialQuery ?? "");
  const sort = useAnimeListSort();
  const [filters, setFilters] = useState<AnimeListFilters>(
    NO_ANIME_LIST_FILTERS,
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const seasonFilter = useSeasonFilterState(initialSeason);
  const { filterYear, filterSeason } = seasonFilter;
  const filterActive = isAnimeListFilterActive(filters);

  const list = useAnimeList(query, toSeasonParam(filterYear, filterSeason), {
    fetchAllPages: filterActive || filterSheetOpen,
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
  const { data: watchHistory, dataUpdatedAt: watchStateUpdatedAt } =
    useWatchHistory();
  const {
    isConnected: isAnnictConnected,
    isLoading: isAnnictConnectionLoading,
  } = useAnnictConnection();
  const promptAnnictTokenError = useAnnictTokenErrorPrompt("anime_list");
  const watchStateByWorkId = useMemo(
    () =>
      new Map<number, WatchState>(
        (watchHistory ?? []).map((h) => [h.annictWorkId, h.state]),
      ),
    [watchHistory],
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

  const { showLoading, hideForError } = listDisplayState(list, sorted.length);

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

  const renderItem = ({ item }: { item: AnimeTitle }) => (
    <AnimeCard
      item={item}
      cardWidth={cardWidth}
      watchState={watchStateByWorkId.get(item.annictWorkId) ?? null}
      watchStateKnown={watchHistory !== undefined}
      watchStateUpdatedAt={watchStateUpdatedAt}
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
        key={`anime-list-${numColumns}`}
        data={showLoading || hideForError ? [] : sorted}
        numColumns={numColumns}
        keyExtractor={(item) => String(item.annictWorkId)}
        contentContainerStyle={[
          styles.listContent,
          listContentStyle(isWide, insets.bottom),
        ]}
        columnWrapperStyle={
          numColumns > 1
            ? [styles.columnWrapper, { width: contentWidth }]
            : undefined
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent=<AnimeListHeader
          contentWidth={contentWidth}
          isWide={isWide}
          query={query}
          onChangeQuery={setQuery}
          summary={resultSummaryText(t, {
            query,
            seasonLabel: formatSeasonLabel(filterYear, filterSeason, t),
            loading: showLoading,
            count: sorted.length,
            countText: resultCountText(t, {
              hasQuery: query.trim().length > 0,
              filterActive,
              visible: sorted.length,
              total: allWorks.length,
            }),
          })}
          sort={sort}
          filterCount={animeListFilterCount(filters)}
          onOpenFilter={() => setFilterSheetOpen(true)}
          seasonFilter={seasonFilter}
        />
        renderItem={renderItem}
        ListEmptyComponent=<AnimeListEmpty
          layout={layout}
          list={list}
          hasQuery={query.trim().length > 0}
          showLoading={showLoading}
          hideForError={hideForError}
          filteredOutAll={filterActive && allWorks.length > 0}
          seasonLabel={formatSeasonLabel(filterYear, filterSeason, t)}
        />
      />
      <AnimeWorkDetailSheet
        work={selectedWork}
        onClose={() => setSelectedWork(null)}
        isFavorite={
          selectedWork != null && favoriteIds.has(selectedWork.annictWorkId)
        }
        isTogglingFavorite={isToggling}
        onToggleFavorite={() => {
          if (selectedWork) toggleFavorite(selectedWork.annictWorkId);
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
        onClose={() => setListTarget(null)}
      />
      {filterSheetOpen ? (
        <AnimeListFilterSheet
          genreOptions={collectAnimeGenres(
            allWorks,
            filters.media,
            filters.genres,
          )}
          filters={filters}
          onChange={setFilters}
          onClose={() => setFilterSheetOpen(false)}
        />
      ) : null}
    </View>
  );
}

function AnimeCard({
  item,
  cardWidth,
  watchState,
  watchStateKnown,
  watchStateUpdatedAt,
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
  cardWidth: number;
  watchState: WatchState | null;
  watchStateKnown: boolean;
  watchStateUpdatedAt: number;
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
  const styles = useAnimeListStyles();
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

  return (
    <>
      <View style={{ width: cardWidth }}>
        <View style={[styles.card, { width: cardWidth }]}>
          {/* カード全体のボタンをコンテンツと兄弟にすると、本文内のピルも
              VoiceOver で個別にフォーカスできる。 */}
          <Pressable
            style={StyleSheet.absoluteFill}
            testID={`anime-item-${item.annictWorkId}`}
            onPress={() => onOpen(item)}
            onPressIn={() => setCardPressed(true)}
            onPressOut={() => setCardPressed(false)}
            accessibilityRole="button"
            accessibilityLabel={
              status.currentState
                ? t("{{title}}（{{state}}）の詳細を開く", {
                    title: item.title,
                    state: t(WATCH_STATUS_LABELS[status.currentState]),
                  })
                : t("{{title}}の詳細を開く", { title: item.title })
            }
          />
          <View
            pointerEvents="box-none"
            style={[
              styles.cardContent,
              cardPressed && styles.cardContentPressed,
            ]}
          >
            <View pointerEvents="none" style={styles.posterContainer}>
              <AnimePoster uri={item.hostedImageUrl} title={item.title} />
            </View>
            <View pointerEvents="box-none" style={styles.cardBody}>
              <View pointerEvents="box-none" style={styles.cardTitleRow}>
                <Text
                  pointerEvents="none"
                  style={styles.cardTitle}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>
                <CardPressableAction style={styles.cardActions}>
                  <AddToWorkListButton
                    onPress={() => onAddToList(item)}
                    title={item.title}
                    testID={`anime-item-add-to-list-${item.annictWorkId}`}
                  />
                  <FavoriteButton
                    isFavorite={isFavorite}
                    disabled={favoriteDisabled}
                    onPress={() => onToggleFavorite(item.annictWorkId)}
                    title={item.title}
                  />
                </CardPressableAction>
              </View>
              <View
                pointerEvents="box-none"
                style={styles.cardStatusRow}
                testID={`anime-item-status-row-${item.annictWorkId}`}
              >
                <CardPressableAction>
                  <View ref={pillAnchorRef} collapsable={false}>
                    <WatchStatusPill
                      state={status.currentState}
                      title={item.title}
                      disabled={status.isSaving}
                      onPress={openStatusPicker}
                      testID={`anime-item-status-${item.annictWorkId}`}
                    />
                  </View>
                </CardPressableAction>
                {broadcastSeason ? (
                  <Text
                    pointerEvents="none"
                    style={styles.cardMeta}
                    numberOfLines={1}
                  >
                    {broadcastSeason}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
          {watchedStamp.trigger > 0 ? (
            <WatchedStampOverlay
              key={watchedStamp.trigger}
              onDone={watchedStamp.complete}
              testID={`anime-item-watched-stamp-${item.annictWorkId}`}
            />
          ) : null}
        </View>
      </View>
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
            <Text className="text-base font-bold text-foreground">
              {item.title}
            </Text>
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

function AnimeListHeader({
  contentWidth,
  isWide,
  query,
  onChangeQuery,
  summary,
  sort,
  filterCount,
  onOpenFilter,
  seasonFilter,
}: {
  contentWidth: number;
  isWide: boolean;
  query: string;
  onChangeQuery: (next: string) => void;
  summary: string;
  sort: ReturnType<typeof useAnimeListSort>;
  filterCount: number;
  onOpenFilter: () => void;
  seasonFilter: ReturnType<typeof useSeasonFilterState>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useAnimeListStyles();
  const palette = useAnimeListPalette();
  const hasQuery = query.trim().length > 0;
  const sortButton = (
    key: SortKey,
    label: string,
    icon: ComponentProps<typeof SortButton>["icon"],
  ) => (
    <SortButton
      label={label}
      icon={icon}
      active={sort.sortKey === key}
      order={sort.sortKey === key ? sort.sortOrder : null}
      onPress={() => sort.toggleSort(key)}
    />
  );
  return (
    <View style={[styles.header, { width: contentWidth }]}>
      <View style={styles.searchBar}>
        <Ionicons name="search" size={20} color={palette.searchIcon} />
        <Input
          style={styles.searchInput}
          placeholder={t("タイトル・よみがな・英語名で検索")}
          value={query}
          onChangeText={onChangeQuery}
          testID="search-input"
          accessibilityLabel={t("アニメ検索")}
        />
        {query ? (
          <TouchableOpacity
            style={styles.clearButton}
            onPress={() => onChangeQuery("")}
            accessibilityRole="button"
            accessibilityLabel={t("検索語をクリア")}
          >
            <Ionicons name="close" size={17} color={palette.clearIcon} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.toolbar}>
        <View style={styles.toolbarTop}>
          <View style={styles.toolbarCopy}>
            <Text style={styles.sectionLabel}>
              {hasQuery ? t("コレクション") : t("シーズンで探す")}
            </Text>
            <Text style={styles.resultText}>{summary}</Text>
            {!hasQuery ? (
              <Text style={styles.noteText}>
                {t("件数は Annict から取得したそのシーズンの全作品数です")}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity
            className="items-center justify-center rounded-lg border border-indigo-200 bg-primary-soft px-3 py-2 dark:border-indigo-800"
            onPress={() => router.push("/tier-lists")}
            accessibilityRole="button"
            accessibilityLabel={t("Tier 表を作る")}
            testID="open-tier-list"
          >
            <View className="flex-row items-center gap-1">
              <Ionicons
                name="trophy-outline"
                size={13}
                color={palette.seasonChipText}
              />
              <Text className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                {t("Tier 表")}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
        <View style={[styles.sortGroup, isWide && styles.sortGroupWide]}>
          {sortButton("title", t("タイトル"), "text-outline")}
          {sortButton("year", t("年度"), "calendar-clear-outline")}
          {sortButton("watchersCount", t("人気"), "flame-outline")}
        </View>
        <Text style={styles.noteText}>
          {t("「人気」は Annict の視聴者数順です")}
        </Text>
        <View style={styles.filterRow}>
          <FilterChip count={filterCount} onPress={onOpenFilter} />
        </View>
      </View>

      {!hasQuery ? (
        <SeasonFilter
          year={seasonFilter.filterYear}
          season={seasonFilter.filterSeason}
          allowAllYear
          onChange={seasonFilter.setSeason}
        />
      ) : null}
    </View>
  );
}

function FilterChip({
  count,
  onPress,
}: {
  count: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  const active = count > 0;
  return (
    <TouchableOpacity
      style={[styles.filterChip, active && styles.filterChipActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        active
          ? t("メディア・ジャンルで絞り込む（{{count}}件適用中）", { count })
          : t("メディア・ジャンルで絞り込む")
      }
      testID="anime-filter-button"
    >
      <Text
        style={[styles.filterChipText, active && styles.filterChipTextActive]}
      >
        {active ? t("絞り込み({{count}})", { count }) : t("絞り込み")}
      </Text>
    </TouchableOpacity>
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
  const styles = useAnimeListStyles();
  const palette = useAnimeListPalette();
  return (
    <View style={styles.emptyState}>
      <View style={[styles.stateIcon, styles.errorIcon]}>
        <Ionicons
          name="cloud-offline-outline"
          size={24}
          color={palette.errorIcon}
        />
      </View>
      <Text style={styles.emptyTitle}>{t("検索に失敗しました")}</Text>
      <Text style={styles.emptyCopy}>
        {rateLimited
          ? t(
              "作品情報の取得が混み合っています。しばらく待ってからお試しください。",
            )
          : t("通信状態を確認して、もう一度お試しください。")}
      </Text>
      <TouchableOpacity
        style={styles.primaryButton}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("作品検索を再試行")}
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
