import { useMemo, useState, type ComponentProps } from "react";
import type { TFunction } from "i18next";
import {
  FlatList,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useAnimeList,
  usePrefetchSeasonWorks,
  useSortedAnimeList,
} from "@/features/works/useAnimeList";
import type {
  AnimeTitle,
  SortKey,
  SortOrder,
} from "@/features/works/useAnimeList";
import { AnnictSoftGate } from "@/features/annict/components/AnnictSoftGate";
import {
  isAnnictRateLimitedError,
  isAnnictTokenError,
} from "@/features/annict";
import { Input } from "@/components/ui";
import { CardPressable } from "@/components/ui/card-pressable";
import { AnimeListSkeleton } from "./AnimeListSkeleton";
import { AnimeListFilterSheet } from "./AnimeListFilterSheet";
import { AnimePoster } from "./AnimePoster";
import { AnimeWorkDetailSheet } from "./AnimeWorkDetailSheet";
import type { WorkDetailSheetTarget } from "./AnimeWorkDetailSheet";
import {
  AddToWorkListButton,
  AddToWorkListSheet,
} from "@/features/work-lists/components";
import { FavoriteButton } from "@/features/favorites/components/FavoriteButton";
import { WatchedStamp } from "./WatchedStamp";
import { SeasonFilter } from "./SeasonFilter";
import { SortButton } from "./SortButton";
import { trackEvent } from "@/lib/events";
import { useWatchHistory } from "@/features/watch-history/useWatchHistory";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@/features/watch-history/watchStatusLabels";
import { useAnimeListPalette, useAnimeListStyles } from "./animeListStyles";
import {
  adjacentSeasonParams,
  currentSeason,
  formatSeasonLabel,
  getAnimeListLayout,
  parseSeasonFilterParam,
  toSeasonParam,
  type SeasonFilterKey,
} from "@/components/anime-list/animeListUtils";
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
} from "@/features/works/animeListSortFilter";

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
    // 人気順は「多い順」が期待値なのでキーごとに既定の向きを持つ。
    setSortOrder(ANIME_LIST_SORT_DEFAULT_ORDER[key]);
  }
  return { sortKey, sortOrder, toggleSort };
}

// シーズン絞り込みの選択状態（初期は JST の今年・今期。API の「今期」判定に揃える）。
// 検索語が空のときだけ効く。通年指定（"all"）はその年の 4 クール全部。
// initialSeason（詳細シートのシーズンチップ等、issue #535）があればそこから始める。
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

// 絞り込み中は「絞り込み後 / 絞り込み前」の件数を出す（視聴履歴と同じ表記）。
// シーズン表示の件数は「Annict から取得したそのシーズンの全作品数」
// （自分の記録数ではない）であることが伝わるよう「全」を冠する（issue #602）。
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

/**
 * 一覧を出すか、ローディング・エラーの空表示にするか。
 *
 * 検索バーは ListHeaderComponent 内にあるため、状態ごとに早期 return すると
 * 入力欄ごと消えてしまう。未連携/ローディング/エラー/未入力は ListEmptyComponent 側で
 * 表現し、検索バーは常に画面に残す。
 */
function listDisplayState(
  list: ReturnType<typeof useAnimeList>,
  visibleCount: number,
) {
  // 作品情報を使える状態でフェッチ中のときだけローディング扱いにする（使えない
  // ときの pending を「連携前」と区別する）。検索語が空でも今期アニメを取得するためローディングを出す。
  // シーズン/検索キー切り替えでキャッシュ未ヒットの間（placeholderData が前回
  // 結果を差し込んでいる間）もローディング扱いにする。前シーズンの一覧を
  // 残したまま新しいラベルを出すと切り替えが効いたか分かりにくいため（issue #173）。
  const fetchingNew =
    list.isLoading || (list.isPlaceholderData && list.isFetching);
  return {
    showLoading: list.canBrowseWorks && fetchingNew,
    // 表示できる作品があるのにバックグラウンド再取得の失敗でエラー画面へ
    // 置き換えない。tier 表側の画像補完ポーリングが同じクエリキーを再取得する
    // （キャッシュ共有）ため、その失敗もここに現れうる。作品が無い初回失敗だけ
    // 空配列にして ListEmptyComponent のエラー表示へ繋げる。
    hideForError: list.isError && visibleCount === 0,
  };
}

function listContentStyle(isWide: boolean, bottomInset: number) {
  return {
    alignItems: isWide ? ("center" as const) : ("flex-start" as const),
    paddingHorizontal: isWide ? 0 : 18,
    // 上端の safe area はライブラリタブ側の SafeAreaView が取る（issue #170）。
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
  // 検索遷移（library?q=）で検索語を入れた状態で開くための初期値。
  // 途中変更は key によるリマウントで反映する（呼び出し側が key を変える）。
  initialQuery?: string | undefined;
  // シーズン一覧遷移（library?season=、issue #535）で指定シーズンを
  // 絞り込んだ状態で開くための初期値（"2026-spring" / 通年 "2026"）。
  // 途中変更は initialQuery と同じく key のリマウントで反映する。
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
  // メディア種別・ジャンル/タグの絞り込み（issue #346）。
  // シーズン絞り込みとは独立に、検索結果・シーズン一覧のどちらにも効く。
  const [filters, setFilters] = useState<AnimeListFilters>(
    NO_ANIME_LIST_FILTERS,
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const seasonFilter = useSeasonFilterState(initialSeason);
  const { filterYear, filterSeason } = seasonFilter;
  const filterActive = isAnimeListFilterActive(filters);

  // 検索語があれば title 検索、無ければ選択中のシーズンで一覧を取得する（クライアント側に
  // 作品マスタは持たず Annict searchWorks をプロキシ経由で叩く）。
  // メディア/ジャンルの絞り込みは取得済みの配列に掛けるため、絞り込み中は
  // 先頭 50 件で打ち止めにならないようタイトル検索でも全ページを追い読みする
  // （issue #346: 後続ページにだけある一致作品を見落とさないため）。
  const list = useAnimeList(query, toSeasonParam(filterYear, filterSeason), {
    fetchAllPages: filterActive || filterSheetOpen,
  });
  const { data, isFetching, refetch, canBrowseWorks } = list;
  const allWorks = data ?? [];

  // 前後シーズンを先読みして切り替え直後の待ちを消す（issue #173）。
  // 表示中のクエリが走っている間は譲り、確定してから発火させる。
  // 検索語があるときはシーズン切り替え自体が起きないので無効化する。
  usePrefetchSeasonWorks(
    adjacentSeasonParams(filterYear, filterSeason),
    list.isSeason && !isFetching,
  );

  const [refreshing, setRefreshing] = useState(false);
  // カード押下で開く作品詳細シートの対象（issue #347）。
  const [selectedWork, setSelectedWork] = useState<AnimeTitle | null>(null);
  // 「リストに追加」シートの対象（issue #377）。
  const [listTarget, setListTarget] = useState<AnimeTitle | null>(null);
  // 取得済みの一覧にメディア/ジャンルの絞り込みを掛けてからソートする
  // （Annict searchWorks には media・ジャンルの絞り込み引数が無いため
  // クライアント側で掛ける。issue #346）。
  const sorted = useSortedAnimeList(
    filterAnimeList(allWorks, filters),
    sort.sortKey,
    sort.sortOrder,
  );
  // 一覧 API は閲覧者の視聴状態を返さないため、自分の視聴履歴と突き合わせる（issue #421）。
  // Annict 未連携のうちは useWatchHistory が無効なので空になり、スタンプは出ない。
  const { data: watchHistory } = useWatchHistory();
  // renderItem（FlatList に渡すため固定するコールバック）の依存に
  // 入るため参照を固定する。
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

  // キャラクター tier 表への入口（issue #169）。対象作品をパラメータで渡し、
  // 画面側は作品のキャスト一覧を取得する。#347 でカード上のボタンから
  // 詳細シートのボタンに移した。
  const openCharacterTierList = (work: WorkDetailSheetTarget) => {
    // キャラクター tier 表を開く操作を計測する（issue #214）。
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

  // 行ごとのコールバック生成を減らすための参照の固定は React Compiler に任せる。
  const renderItem = ({ item }: { item: AnimeTitle }) => (
    <AnimeCard
      item={item}
      cardWidth={cardWidth}
      watched={watchStateByWorkId.get(item.annictWorkId) === "WATCHED"}
      isFavorite={favoriteIds.has(item.annictWorkId)}
      favoriteDisabled={isToggling}
      onOpen={setSelectedWork}
      onAddToList={setListTarget}
      onToggleFavorite={toggleFavorite}
    />
  );

  return (
    <View className="flex-1 bg-white dark:bg-slate-900">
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
        ListHeaderComponent={
          <AnimeListHeader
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
        }
        renderItem={renderItem}
        ListEmptyComponent={
          <AnimeListEmpty
            layout={layout}
            list={list}
            hasQuery={query.trim().length > 0}
            showLoading={showLoading}
            hideForError={hideForError}
            // サーバーの結果はあったが絞り込みで全件落ちた状態（空状態の案内を分ける）。
            filteredOutAll={filterActive && allWorks.length > 0}
            seasonLabel={formatSeasonLabel(filterYear, filterSeason, t)}
          />
        }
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
          // ジャンル絞り込みの選択肢は一覧に出る作品から作る（存在しないジャンルを出さない）。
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
  watched,
  isFavorite,
  favoriteDisabled,
  onOpen,
  onAddToList,
  onToggleFavorite,
}: {
  item: AnimeTitle;
  cardWidth: number;
  watched: boolean;
  isFavorite: boolean;
  favoriteDisabled: boolean;
  onOpen: (item: AnimeTitle) => void;
  onAddToList: (item: AnimeTitle) => void;
  onToggleFavorite: (annictWorkId: number) => void;
}) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  return (
    <CardPressable
      style={[styles.card, { width: cardWidth }]}
      contentStyle={styles.cardInner}
      testID={`anime-item-${item.annictWorkId}`}
      onPress={() => onOpen(item)}
      accessibilityLabel={
        watched
          ? t("{{title}}（{{state}}）の詳細を開く", {
              title: item.title,
              state: t(WATCH_STATUS_LABELS.WATCHED),
            })
          : t("{{title}}の詳細を開く", { title: item.title })
      }
    >
      <AnimePoster uri={item.hostedImageUrl} title={item.title} />
      <View style={styles.cardBody}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          {/* Web ではコンテンツ全体が pointer-events:none のラッパー内に
            あるため、この View でボタンのイベントを復活させる
            （CardPressable.web.tsx 参照） */}
          <View style={styles.cardActions} pointerEvents="auto">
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
          </View>
        </View>
      </View>
      {watched ? (
        <WatchedStamp
          testID={`anime-item-watched-stamp-${item.annictWorkId}`}
        />
      ) : null}
    </CardPressable>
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
            {/* シーズン件数は自分の記録数ではなく Annict の全作品数
                であることを注記する（issue #602）。 */}
            {!hasQuery ? (
              <Text style={styles.noteText}>
                {t("件数は Annict から取得したそのシーズンの全作品数です")}
              </Text>
            ) : null}
          </View>
          {/* Tier 表の作成導線（issue #169/#348）。ヒーロー内の大きな
              ボタンをやめ、ツールバー行のコンパクトなボタンにする（issue #170）。
              シーズン版・自由作成版の選択はハブ画面（/tier-lists）で行う。 */}
          <TouchableOpacity
            className="items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 dark:border-indigo-800 dark:bg-indigo-950"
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
        {/* 「人気」が Annict の視聴者数（watchersCount）順であることを
            ユーザーに伝える注記（issue #602）。 */}
        <Text style={styles.noteText}>
          {t("「人気」は Annict の視聴者数順です")}
        </Text>
        {/* メディア種別・ジャンル/タグの絞り込み導線（issue #346）。
            選択自体は AnimeListFilterSheet（ボトムシート）で行う。 */}
        <View style={styles.filterRow}>
          <FilterChip count={filterCount} onPress={onOpenFilter} />
        </View>
      </View>

      {/* シーズン絞り込みは title 検索時には効かないため、検索語が無いときだけ出す。 */}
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
  // 連携状態（SecureStore）・共用トークン有無の確認中は canBrowseWorks=false になるため、
  // 連携済みユーザーに一瞬ソフトゲートを見せて誤って OAuth を再開させないよう、
  // 確定するまではローディング表示（スケルトン）にとどめる（watch-history と挙動を揃える）。
  if (list.isAccessLoading) return skeleton;
  // 共用トークンの失効など、本人が連携すれば直るエラーは連携誘導に切り替える（issue #561）。
  // 未連携でも共用トークンで検索できる。共用トークンが無い・使えないときだけ、
  // 検索結果ではなく連携誘導を出す。ソフトゲートからその場で連携できる。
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
  // カード型スケルトンで即時フィードバックする（issue #173）。
  // シーズン切り替えの約 5 秒の間、スピナーだけだと操作が効いたか
  // 不安になるため、実カードと同じ配置のプレースホルダーを敷く。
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
  // 検索語が空のときは選択シーズンの作品を取得しているが、結果が 0 件のケース。
  // 放送前で未登録のシーズンで起こりうる。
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
