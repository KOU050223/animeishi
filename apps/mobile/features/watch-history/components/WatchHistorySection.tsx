import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ActivityIndicator,
  View,
  FlatList,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  type ViewInstance,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { Text } from "@mobile/components/ui/Text";
import { useThemeColors } from "@mobile/lib/theme";
import {
  useWatchHistoryIndex,
  useWatchHistoryPages,
  useWatchHistorySummary,
  useUpsertWatchHistory,
  useDeleteWatchHistory,
  WATCH_STATUS_LABELS,
} from "@mobile/features/watch-history/useWatchHistory";
import type {
  WatchHistoryIndexItem,
  WatchHistoryItem,
  WatchHistorySummaryResponse,
  UpsertWatchHistoryError,
} from "@mobile/features/watch-history/useWatchHistory";
import { filterWatchingBySeason } from "@mobile/features/watch-history/currentSeasonWatching";
import {
  useSeasonWatchingProgress,
  type SeasonWatchingProgressItem,
} from "@mobile/features/watch-history/useSeasonWatchingProgress";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { useAnalysis } from "@mobile/features/analysis/useAnalysis";
import { ApiRequestError } from "@mobile/lib/apiError";
import { alert, confirm } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";
import { useAnnictConnection } from "@mobile/features/annict";
import { AnnictSoftGate } from "@mobile/features/annict/components/AnnictSoftGate";
import { LibraryOptionSheet } from "@mobile/features/library/components/LibraryOptionSheet";
import { CardPressableAction } from "@mobile/components/ui/card-pressable";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { AnimeWorkDetailSheet } from "@mobile/features/works/components/AnimeWorkDetailSheet";
import type { WorkDetailSheetTarget } from "@mobile/features/works/components/AnimeWorkDetailSheet";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import { WatchStatusPill } from "@mobile/features/watch-history/components/WatchStatusPill";
import { WatchStatusPicker } from "@mobile/features/watch-history/components/status-picker";
import type { SaveFeedbackState } from "@mobile/features/watch-history/useWorkStatus";
import {
  useWatchedStampTrigger,
  WatchedStampOverlay,
} from "@mobile/features/watch-history/components/watched-stamp";
import {
  GRID_GAP,
  currentSeason,
  formatWorkSeason,
  getRowListGridLayout,
} from "@mobile/components/anime-list/animeListUtils";
import { PcPageContainer } from "@mobile/components/layout/PageContainer";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useDebouncedValue } from "@mobile/lib/useDebouncedValue";
import { WatchHistoryDesktopRail } from "@mobile/features/watch-history/components/WatchHistoryDesktopRail";
import type { WatchHistorySummary } from "@mobile/features/watch-history/watchHistoryStats";
import {
  NO_WATCH_HISTORY_FILTERS,
  WATCH_HISTORY_SORT_KEYS,
  WATCH_HISTORY_SORT_LABELS,
  isWatchHistoryFilterActive,
} from "@mobile/features/watch-history/watchHistorySortFilter";
import type {
  WatchHistoryDecade,
  WatchHistoryFilters,
  WatchHistorySortKey,
} from "@mobile/features/watch-history/watchHistorySortFilter";

const WATCH_STATUSES = [
  "WATCHING",
  "WATCHED",
  "WANNA_WATCH",
  "ON_HOLD",
  "STOP_WATCHING",
] as const;

type WatchStatus = (typeof WATCH_STATUSES)[number];

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 250;

function mergeWatchHistorySummary(
  serverSummary: WatchHistorySummaryResponse | undefined,
  indexItems: readonly WatchHistoryIndexItem[] | undefined,
  fallbackAllCount: number,
): WatchHistorySummary {
  const now = new Date();
  const currentYear = serverSummary?.currentYear ?? now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const statusCounts: Record<WatchStatus, number> = serverSummary
    ? { ...serverSummary.statusCounts }
    : {
        WATCHING: 0,
        WATCHED: 0,
        WANNA_WATCH: 0,
        ON_HOLD: 0,
        STOP_WATCHING: 0,
      };
  let totalCount = serverSummary?.totalCount ?? fallbackAllCount;
  let completionRate = serverSummary?.completionRate ?? null;

  if (indexItems) {
    statusCounts.WATCHING = 0;
    statusCounts.WATCHED = 0;
    statusCounts.WANNA_WATCH = 0;
    statusCounts.ON_HOLD = 0;
    statusCounts.STOP_WATCHING = 0;
    for (const item of indexItems) {
      statusCounts[item.state] += 1;
    }
    totalCount = indexItems.length;
    const started =
      statusCounts.WATCHED +
      statusCounts.WATCHING +
      statusCounts.ON_HOLD +
      statusCounts.STOP_WATCHING;
    completionRate =
      started > 0 ? Math.round((statusCounts.WATCHED / started) * 100) : null;
  }

  return {
    totalCount,
    statusCounts,
    completionRate,
    topGenres: serverSummary?.topGenres ?? [],
    currentYear,
    currentMonth,
    yearlyTotal: serverSummary?.yearlyTotal ?? 0,
    monthlyCounts:
      serverSummary?.monthlyCounts ?? Array.from({ length: 12 }, () => 0),
  };
}

type FailureKind = "update" | "delete";
type FailureNotice = { kind: FailureKind; title: string; message: string };

function mergedFailureMessage(
  kind: FailureKind,
  count: number,
  t: TFunction,
): string {
  return kind === "update"
    ? t("{{count}}件の視聴ステータス更新に失敗しました。", { count })
    : t("{{count}}件の視聴履歴削除に失敗しました", { count });
}

const STATUS_TOAST_MS = 5000;

function flushFailureQueue(
  queue: FailureNotice[],
  alertOpenRef: { current: boolean },
  t: TFunction,
): void {
  if (alertOpenRef.current) return;
  const first = queue.shift();
  if (!first) return;
  let count = 1;
  while (queue[0]?.kind === first.kind) {
    queue.shift();
    count += 1;
  }
  alertOpenRef.current = true;
  alert(
    first.title,
    count === 1 ? first.message : mergedFailureMessage(first.kind, count, t),
    {
      okLabel: "OK",
      onClose: () => {
        alertOpenRef.current = false;
        flushFailureQueue(queue, alertOpenRef, t);
      },
    },
  );
}

// pull-to-refresh。refetch が reject しても refreshing を必ず戻す。
// try/finally を含むためコンポーネント内に置くと React Compiler が
// 最適化できず、モジュール関数に切り出す。
async function refreshWatchHistory(
  setRefreshing: (refreshing: boolean) => void,
  refetch: () => Promise<unknown>,
): Promise<void> {
  setRefreshing(true);
  try {
    await refetch();
  } finally {
    setRefreshing(false);
  }
}

function formatCompactWatchers(
  count: number,
  language: string,
  t: TFunction,
): string {
  if (language.startsWith("ja") && count >= 10000) {
    const man = (count / 10000).toFixed(1).replace(/\.0$/, "");
    return t("{{count}}万人", { count: man });
  }
  if (!language.startsWith("ja") && count >= 1000) {
    const k = (count / 1000).toFixed(1).replace(/\.0$/, "");
    return `${k}K`;
  }
  return t("{{count}}人", { count: count.toLocaleString(language) });
}

function formatEpisodeProgress(
  progress: SeasonWatchingProgressItem | undefined,
  t: TFunction,
): string | null {
  if (!progress || progress.episodesCount <= 0) return null;
  return t("{{watched}} / {{total}} 話", {
    watched: progress.watchedEpisodesCount,
    total: progress.episodesCount,
  });
}

type StatusUndoToast = {
  annictWorkId: number;
  title: string;
  previousState: WatchStatus;
  toLabel: string;
};

function useWatchHistoryMutations(
  histories: readonly WatchHistoryItem[],
  indexItems: readonly WatchHistoryIndexItem[] | undefined,
) {
  const { t } = useTranslation();
  const upsert = useUpsertWatchHistory();
  const remove = useDeleteWatchHistory();
  const [statusToast, setStatusToast] = useState<StatusUndoToast | null>(null);
  const statusToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const failureQueueRef = useRef<FailureNotice[]>([]);
  const failureAlertOpenRef = useRef(false);
  const notifyFailure = (kind: FailureKind, title: string, message: string) => {
    failureQueueRef.current.push({ kind, title, message });
    flushFailureQueue(failureQueueRef.current, failureAlertOpenRef, t);
  };

  useEffect(
    () => () => {
      if (statusToastTimer.current) clearTimeout(statusToastTimer.current);
    },
    [],
  );

  function confirmDelete(annictWorkId: number) {
    confirm(
      t("視聴履歴を削除"),
      t("この視聴履歴を削除しますか？"),
      () => {
        // 呼び出し別コールバック（mutate の第2引数）は連続 mutate で
        // 前の呼び出し分が発火しないため、mutation 個別に reject する
        // mutateAsync の promise で失敗を拾う。
        // ApiRequestError はユーザー向け日本語メッセージを持つ。
        // ネットワーク断等の技術メッセージはそのまま出さず固定文言に寄せる。
        void remove
          .mutateAsync(annictWorkId)
          .catch((e: unknown) =>
            notifyFailure(
              "delete",
              t("削除できませんでした"),
              e instanceof ApiRequestError
                ? t(e.message, { defaultValue: e.message })
                : t("視聴履歴の削除に失敗しました"),
            ),
          );
      },
      {
        confirmLabel: t("削除"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  }

  // 呼び出し別コールバック（mutate の第2引数）は連続 mutate で
  // 前の呼び出し分が発火しないため、mutation 個別に reject する
  // mutateAsync の promise で失敗を拾う。
  // 「元の状態に戻しました」と言えるのは表示が実際に
  // 巻き戻された場合だけ。後続の楽観値が残る失敗は onError が
  // ロールバックをスキップするため、onError がエラーへ記録する
  // rolledBack で文言を分ける。
  function notifyUpdateFailure(e: unknown) {
    const rolledBack = (e as UpsertWatchHistoryError).rolledBack === true;
    notifyFailure(
      "update",
      t("更新できませんでした"),
      rolledBack
        ? t("視聴ステータスを更新できませんでした。元の状態に戻しました。")
        : t("一部の更新に失敗しました。"),
    );
  }

  function showStatusToast(toast: StatusUndoToast) {
    setStatusToast(toast);
    if (statusToastTimer.current) clearTimeout(statusToastTimer.current);
    statusToastTimer.current = setTimeout(
      () => setStatusToast(null),
      STATUS_TOAST_MS,
    );
  }

  function dismissStatusToast() {
    if (statusToastTimer.current) clearTimeout(statusToastTimer.current);
    setStatusToast(null);
  }

  function changeStatus(
    item: WatchHistoryItem,
    next: WatchStatus,
    onSaved?: () => void,
  ) {
    if (next === item.state) return;
    const previous = item.state;
    trackEvent(
      "watch_status_change",
      trackEventAttributes({
        from: previous,
        to: next,
      }),
    );
    void upsert
      .mutateAsync({ annictWorkId: item.annictWorkId, data: { state: next } })
      .then(() => {
        onSaved?.();
      })
      .catch((e) => {
        if ((e as UpsertWatchHistoryError).rolledBack === true) {
          setStatusToast((cur) =>
            cur?.annictWorkId === item.annictWorkId ? null : cur,
          );
        }
        notifyUpdateFailure(e);
      });
    showStatusToast({
      annictWorkId: item.annictWorkId,
      title: item.title,
      previousState: previous,
      toLabel: t(WATCH_STATUS_LABELS[next]),
    });
  }

  function undoStatusChange() {
    const toast = statusToast;
    dismissStatusToast();
    if (!toast) return;
    const current =
      indexItems?.find((h) => h.annictWorkId === toast.annictWorkId)?.state ??
      histories.find((h) => h.annictWorkId === toast.annictWorkId)?.state;
    if (current == null || current === toast.previousState) return;
    trackEvent(
      "watch_status_change",
      trackEventAttributes({
        from: current,
        to: toast.previousState,
      }),
    );
    void upsert
      .mutateAsync({
        annictWorkId: toast.annictWorkId,
        data: { state: toast.previousState },
      })
      .catch(notifyUpdateFailure);
  }

  return { statusToast, changeStatus, confirmDelete, undoStatusChange };
}

export function WatchHistorySection({
  externalQuery,
}: {
  externalQuery?: string | undefined;
} = {}) {
  const { t } = useTranslation();
  const { isConnected, isLoading: isConnectionLoading } = useAnnictConnection();
  const view = useWatchHistoryView();
  const trimmedQuery = externalQuery?.trim() ?? "";
  const debouncedQuery = useDebouncedValue(trimmedQuery, SEARCH_DEBOUNCE_MS);
  const searchQuery = trimmedQuery === "" ? "" : debouncedQuery;

  const indexQuery = useWatchHistoryIndex();
  const initialSyncPending =
    isConnected && indexQuery.data === undefined && indexQuery.isLoading;
  const pagesQuery = useWatchHistoryPages({
    sort: view.sortKey,
    states: view.filters.states,
    decade: view.filters.decade,
    q: searchQuery,
    limit: PAGE_SIZE,
    enabled: !initialSyncPending,
  });
  const summaryQuery = useWatchHistorySummary({
    enabled: !initialSyncPending,
  });

  if (
    isConnectionLoading ||
    (isConnected &&
      (initialSyncPending || (pagesQuery.isLoading && !pagesQuery.hasData)))
  ) {
    return (
      <View className="flex-1 bg-background">
        <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
      </View>
    );
  }

  if (!isConnected) {
    return (
      <View className="flex-1 bg-background">
        <AnnictSoftGate
          description="視聴履歴を表示するには Annict との連携が必要です。連携すると、Annict の視聴記録がアニメ名刺に反映されます。"
          surface="watch_history"
          testID="watch-history-soft-gate"
        />
      </View>
    );
  }

  if (
    (pagesQuery.isError && !pagesQuery.hasData) ||
    (indexQuery.isError && !indexQuery.data && !pagesQuery.hasData)
  ) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text tone="danger" className="mb-4 text-center">
          {t("視聴履歴の取得に失敗しました")}
        </Text>
        <TouchableOpacity
          className="rounded-control bg-primary px-6 py-3"
          onPress={() => {
            void indexQuery.refetch();
            void pagesQuery.refetch();
            void summaryQuery.refetch();
          }}
          accessibilityRole="button"
          accessibilityLabel={t("視聴履歴を再取得")}
        >
          <Text variant="label" tone="onPrimary">
            {t("再試行")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  const refetchAll = async () => {
    await indexQuery.refetch();
    await Promise.all([pagesQuery.refetch(), summaryQuery.refetch()]);
  };

  return (
    <WatchHistoryList
      histories={pagesQuery.items}
      indexItems={indexQuery.data?.items}
      summaryData={summaryQuery.data}
      totalCount={pagesQuery.totalCount}
      allCount={pagesQuery.allCount}
      hasNextPage={Boolean(pagesQuery.hasNextPage)}
      isFetchingNextPage={pagesQuery.isFetchingNextPage}
      fetchNextPage={() => pagesQuery.fetchNextPage()}
      refetch={refetchAll}
      view={view}
      searchQuery={searchQuery}
    />
  );
}

function useWatchHistoryView() {
  const [sortKey, setSortKey] = useState<WatchHistorySortKey>("updatedAt");
  const [filters, setFilters] = useState<WatchHistoryFilters>(
    NO_WATCH_HISTORY_FILTERS,
  );
  return { sortKey, setSortKey, filters, setFilters };
}

function WatchHistoryList({
  histories,
  indexItems,
  summaryData,
  totalCount,
  allCount,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  refetch,
  view,
  searchQuery,
}: {
  histories: WatchHistoryItem[];
  indexItems: readonly WatchHistoryIndexItem[] | undefined;
  summaryData: WatchHistorySummaryResponse | undefined;
  totalCount: number;
  allCount: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
  refetch: () => Promise<unknown>;
  view: ReturnType<typeof useWatchHistoryView>;
  searchQuery: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { showSidebar, isDesktop } = useResponsiveLayout();
  const [refreshing, setRefreshing] = useState(false);
  const [detailWork, setDetailWork] = useState<WatchHistoryItem | null>(null);
  const { sortKey, setSortKey, filters, setFilters } = view;
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [decadeSheetOpen, setDecadeSheetOpen] = useState(false);
  const mutations = useWatchHistoryMutations(histories, indexItems);
  const { width } = useWindowDimensions();
  const grid = getRowListGridLayout(width);
  const isGrid = grid.numColumns > 1;

  const favoriteIds = useFavoriteIds();
  const summary = useMemo(
    () => mergeWatchHistorySummary(summaryData, indexItems, allCount),
    [summaryData, indexItems, allCount],
  );
  const { year: currentSeasonYear, key: currentSeasonKey } = currentSeason();
  const currentSeasonCode = `${currentSeasonYear}-${currentSeasonKey}`;
  const hasCurrentSeasonWatching =
    showSidebar &&
    (filterWatchingBySeason(histories, currentSeasonCode).length > 0 ||
      (hasNextPage && summary.statusCounts.WATCHING > 0));
  const { byWorkId: progressByWorkId } = useSeasonWatchingProgress(
    currentSeasonCode,
    hasCurrentSeasonWatching,
  );
  const { toggle: toggleFavorite, isPending: isTogglingFavorite } =
    useToggleFavorite(favoriteIds, {
      onError: (e) =>
        alert(
          t("推しを更新できませんでした"),
          e instanceof ApiRequestError
            ? t(e.message, { defaultValue: e.message })
            : t("推しの更新に失敗しました"),
          { okLabel: t("OK") },
        ),
    });

  const searchActive = Boolean(searchQuery);
  const filterActive = isWatchHistoryFilterActive(filters) || searchActive;
  const effectiveAllCount = indexItems ? indexItems.length : allCount;
  const decades = summaryData?.decades ?? [];

  function updateSort(next: WatchHistorySortKey) {
    setSortKey(next);
  }

  function updateFilters(next: WatchHistoryFilters) {
    setFilters(next);
  }

  function handleEndReached() {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }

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

  if (showSidebar) {
    const allStatesSelected = filters.states.length === 0;
    const toggleStatus = (state: WatchStatus) => {
      const nextStates = filters.states.includes(state)
        ? filters.states.filter((s) => s !== state)
        : [...filters.states, state];
      updateFilters({ ...filters, states: nextStates });
    };
    const decadeLabel =
      filters.decade === null
        ? t("放送年代")
        : filters.decade === "unknown"
          ? t("年不明")
          : t("{{decade}}年代", { decade: filters.decade });
    const decadeActive = filters.decade !== null;

    const listColumn = (
      <View className="min-w-0 flex-1 gap-4">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <View
            className="flex-row flex-wrap items-center gap-2"
            testID="watch-history-status-chips"
          >
            <StatusFilterChip
              label={`${t("すべて")} ${summary.totalCount}`}
              selected={allStatesSelected}
              onPress={() => updateFilters({ ...filters, states: [] })}
              accessibilityLabel={t("すべてのステータスを表示")}
              testID="watch-history-status-chip-all"
            />
            {WATCH_STATUSES.map((status) => (
              <StatusFilterChip
                key={status}
                label={`${t(WATCH_STATUS_LABELS[status])} ${summary.statusCounts[status]}`}
                selected={filters.states.includes(status)}
                onPress={() => toggleStatus(status)}
                accessibilityLabel={t("{{label}}で絞り込む", {
                  label: t(WATCH_STATUS_LABELS[status]),
                })}
                testID={`watch-history-status-chip-${status}`}
              />
            ))}
          </View>

          <View className="flex-row items-center gap-2">
            <TouchableOpacity
              className="h-[34px] flex-row items-center gap-1 rounded-pill border border-border bg-surface px-3"
              onPress={() => setSortSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t("並べ替え（現在：{{label}}）", {
                label: t(WATCH_HISTORY_SORT_LABELS[sortKey]),
              })}
              testID="watch-history-sort-button"
            >
              <Text variant="subhead" tone="secondary" className="font-medium">
                {t(WATCH_HISTORY_SORT_LABELS[sortKey])}
              </Text>
              <Ionicons
                name="swap-vertical"
                size={14}
                color={colors.textMuted}
              />
            </TouchableOpacity>
            <TouchableOpacity
              className={`h-[34px] flex-row items-center gap-1 rounded-pill px-3 ${
                decadeActive
                  ? "bg-foreground"
                  : "border border-border bg-surface"
              }`}
              onPress={() => setDecadeSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={
                decadeActive
                  ? t("放送年代で絞り込む（現在：{{label}}）", {
                      label: decadeLabel,
                    })
                  : t("放送年代で絞り込む")
              }
              testID="watch-history-decade-button"
            >
              <Text
                variant="subhead"
                tone={decadeActive ? "onPrimary" : "secondary"}
                className={
                  decadeActive
                    ? "font-semibold text-on-foreground"
                    : "font-medium"
                }
              >
                {decadeLabel}
              </Text>
              <Ionicons
                name="chevron-down"
                size={14}
                color={decadeActive ? colors.onForeground : colors.textMuted}
              />
            </TouchableOpacity>
          </View>
        </View>

        <View
          className="overflow-hidden rounded-card border border-border bg-surface"
          testID="watch-history-list"
        >
          <View className="flex-row items-center gap-4 border-b border-border-muted bg-surface-muted px-4 py-2">
            <Text variant="caption" tone="muted" className="flex-1 font-medium">
              {t("作品")}
            </Text>
            <Text
              variant="caption"
              tone="muted"
              className="w-[88px] font-medium"
            >
              {t("放送")}
            </Text>
            <Text
              variant="caption"
              tone="muted"
              className="w-[88px] font-medium"
            >
              {t("進み具合")}
            </Text>
            <Text
              variant="caption"
              tone="muted"
              className="w-[116px] text-right font-medium"
            >
              {t("状態")}
            </Text>
          </View>
          {histories.length === 0 ? (
            <View className="items-center justify-center py-16">
              <Text tone="muted" className="text-center">
                {effectiveAllCount > 0 && filterActive
                  ? t("絞り込み条件に一致する履歴がありません。")
                  : t(
                      "視聴履歴がありません。\nアニメ一覧から追加してください。",
                    )}
              </Text>
            </View>
          ) : (
            histories.map((item, index) => (
              <WatchHistoryRow
                key={item.annictWorkId}
                history={item}
                progress={progressByWorkId.get(item.annictWorkId)}
                isGrid={false}
                isTableRow
                columnWidth={0}
                isFirst={index === 0}
                isLast={index === histories.length - 1}
                onStatusChange={(next, onSaved) =>
                  mutations.changeStatus(item, next, onSaved)
                }
                onDelete={() => mutations.confirmDelete(item.annictWorkId)}
                onOpenDetail={() => setDetailWork(item)}
              />
            ))
          )}
        </View>

        {hasNextPage ? (
          <View className="items-center pt-1">
            <TouchableOpacity
              onPress={handleEndReached}
              disabled={isFetchingNextPage}
              accessibilityRole="button"
              accessibilityLabel={t("さらに読み込む")}
              className="rounded-control border border-border bg-surface px-5 py-2.5"
            >
              {isFetchingNextPage ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text
                  variant="subhead"
                  tone="primary"
                  className="font-semibold"
                >
                  {t("さらに読み込む")}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );

    return (
      <View className="flex-1 bg-background">
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 48 }}
          showsVerticalScrollIndicator={false}
        >
          <PcPageContainer className="pt-2">
            {isDesktop ? (
              <View className="flex-row items-start gap-6">
                {listColumn}
                <WatchHistoryDesktopRail summary={summary} />
              </View>
            ) : (
              <View className="gap-4">
                <WatchHistoryDesktopRail summary={summary} horizontal />
                {listColumn}
              </View>
            )}
          </PcPageContainer>
        </ScrollView>

        {sortSheetOpen ? (
          <WatchHistorySortSheet
            sortKey={sortKey}
            onSelect={(key) => {
              updateSort(key);
              setSortSheetOpen(false);
            }}
            onClose={() => setSortSheetOpen(false)}
          />
        ) : null}

        {decadeSheetOpen ? (
          <DecadeFilterSheet
            decades={decades}
            selectedDecade={filters.decade}
            onSelect={(decade) => {
              updateFilters({ ...filters, decade });
              setDecadeSheetOpen(false);
            }}
            onClose={() => setDecadeSheetOpen(false)}
          />
        ) : null}

        <AnimeWorkDetailSheet
          work={detailWork}
          onClose={() => setDetailWork(null)}
          isFavorite={
            detailWork != null && favoriteIds.has(detailWork.annictWorkId)
          }
          isTogglingFavorite={isTogglingFavorite}
          onToggleFavorite={() => {
            if (detailWork) toggleFavorite(detailWork.annictWorkId);
          }}
          onOpenCharacterTierList={openCharacterTierList}
        />

        <StatusUndoToastLayer
          toast={mutations.statusToast}
          bottom={insets.bottom}
          onUndo={mutations.undoStatusChange}
        />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        testID="watch-history-list"
        // numColumns の途中変更は未対応なので、列数が変わるたびに再マウントする
        // （アニメ一覧と同じ対処）。
        key={`watch-history-${grid.numColumns}`}
        data={histories}
        numColumns={grid.numColumns}
        keyExtractor={(item) => String(item.annictWorkId)}
        // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
        // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingHorizontal: isGrid ? 0 : 16,
          paddingTop: 8,
          // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
          paddingBottom: 32 + insets.bottom,
          ...(isGrid ? { alignItems: "center" as const } : null),
        }}
        columnWrapperStyle={
          isGrid
            ? {
                width: grid.contentWidth,
                gap: GRID_GAP,
                justifyContent: "flex-start",
                marginBottom: GRID_GAP,
              }
            : undefined
        }
        refreshing={refreshing}
        onRefresh={() => refreshWatchHistory(setRefreshing, refetch)}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        showsVerticalScrollIndicator={false}
        // AI 視聴傾向分析・件数・ステータスチップ・並べ替え/放送年代はヘッダーとして
        // 一覧と一緒に流す（issue #470）。要素として渡し、リマウントを避ける。
        ListHeaderComponent=<WatchHistoryListHeader
          contentWidth={isGrid ? grid.contentWidth : undefined}
          visibleCount={totalCount}
          totalCount={effectiveAllCount}
          filterActive={filterActive}
          filters={filters}
          sortKey={sortKey}
          onChangeFilters={updateFilters}
          onOpenSort={() => setSortSheetOpen(true)}
          onOpenDecade={() => setDecadeSheetOpen(true)}
        />
        renderItem={({ item, index }) => (
          <WatchHistoryRow
            history={item}
            isGrid={isGrid}
            columnWidth={grid.columnWidth}
            isFirst={index === 0}
            isLast={index === histories.length - 1}
            onStatusChange={(next, onSaved) =>
              mutations.changeStatus(item, next, onSaved)
            }
            onDelete={() => mutations.confirmDelete(item.annictWorkId)}
            onOpenDetail={() => setDetailWork(item)}
          />
        )}
        ListFooterComponent={
          isFetchingNextPage ? (
            <View className="items-center py-4">
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View className="items-center justify-center py-16">
            <Text tone="muted" className="text-center">
              {effectiveAllCount > 0 && filterActive
                ? t("絞り込み条件に一致する履歴がありません。")
                : t("視聴履歴がありません。\nアニメ一覧から追加してください。")}
            </Text>
          </View>
        }
      />

      {sortSheetOpen ? (
        <WatchHistorySortSheet
          sortKey={sortKey}
          onSelect={(key) => {
            updateSort(key);
            setSortSheetOpen(false);
          }}
          onClose={() => setSortSheetOpen(false)}
        />
      ) : null}

      {decadeSheetOpen ? (
        <DecadeFilterSheet
          decades={decades}
          selectedDecade={filters.decade}
          onSelect={(decade) => {
            updateFilters({ ...filters, decade });
            setDecadeSheetOpen(false);
          }}
          onClose={() => setDecadeSheetOpen(false)}
        />
      ) : null}

      <AnimeWorkDetailSheet
        work={detailWork}
        onClose={() => setDetailWork(null)}
        isFavorite={
          detailWork != null && favoriteIds.has(detailWork.annictWorkId)
        }
        isTogglingFavorite={isTogglingFavorite}
        onToggleFavorite={() => {
          if (detailWork) toggleFavorite(detailWork.annictWorkId);
        }}
        onOpenCharacterTierList={openCharacterTierList}
      />

      <StatusUndoToastLayer
        toast={mutations.statusToast}
        bottom={insets.bottom}
        onUndo={mutations.undoStatusChange}
      />
    </View>
  );
}

function ViewingAnalysisCard() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data } = useAnalysis();
  const analysis = data?.analysis ?? null;

  const subtitle = (() => {
    if (!analysis) {
      return t("視聴履歴をもとに AI が好みを分析");
    }
    const epithet = analysis.epithet?.trim();
    const genres = analysis.recommendedGenres.slice(0, 2).join(" / ");
    if (epithet && genres) {
      return `${epithet}・${genres}`;
    }
    if (epithet) return epithet;
    if (analysis.summary.trim()) return analysis.summary.trim();
    return t("視聴履歴をもとに AI が好みを分析");
  })();

  return (
    <Pressable
      onPress={() => router.push("/analysis")}
      accessibilityRole="button"
      accessibilityLabel={t("AI 視聴傾向分析を開く")}
      testID="watch-history-analysis-card"
      className="flex-row items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-3"
    >
      <View className="h-9 w-9 items-center justify-center">
        <Ionicons name="pie-chart-outline" size={20} color={colors.primary} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="subtitle">{t("あなたの視聴傾向")}</Text>
        <Text variant="subhead" tone="muted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function WatchHistoryListHeader({
  contentWidth,
  visibleCount,
  totalCount,
  filterActive,
  filters,
  sortKey,
  onChangeFilters,
  onOpenSort,
  onOpenDecade,
}: {
  contentWidth: number | undefined;
  visibleCount: number;
  totalCount: number;
  filterActive: boolean;
  filters: WatchHistoryFilters;
  sortKey: WatchHistorySortKey;
  onChangeFilters: (next: WatchHistoryFilters) => void;
  onOpenSort: () => void;
  onOpenDecade: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const allStatesSelected = filters.states.length === 0;

  function toggleStatus(state: WatchStatus) {
    const nextStates = filters.states.includes(state)
      ? filters.states.filter((s) => s !== state)
      : [...filters.states, state];
    onChangeFilters({ ...filters, states: nextStates });
  }

  const decadeLabel =
    filters.decade === null
      ? t("放送年代")
      : filters.decade === "unknown"
        ? t("年不明")
        : t("{{decade}}年代", { decade: filters.decade });
  const decadeActive = filters.decade !== null;

  return (
    <View
      className="gap-3 pb-3"
      style={
        contentWidth !== undefined
          ? { width: contentWidth, alignSelf: "center" }
          : undefined
      }
    >
      <ViewingAnalysisCard />

      <Text
        variant="body"
        className="pt-1 font-semibold"
        testID="watch-history-count"
      >
        {filterActive
          ? t("{{visible}} / {{total}} 作品を記録", {
              visible: visibleCount,
              total: totalCount,
            })
          : t("{{count}} 作品を記録", { count: totalCount })}
      </Text>

      {/* react-native-web の ScrollView は flexGrow/flexShrink が 1 既定で、
          兄弟要素に押されて高さが潰れうるため明示的に無効化する（#371）。 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ gap: 6 }}
        testID="watch-history-status-chips"
      >
        <StatusFilterChip
          label={t("すべて")}
          selected={allStatesSelected}
          onPress={() => onChangeFilters({ ...filters, states: [] })}
          accessibilityLabel={t("すべてのステータスを表示")}
          testID="watch-history-status-chip-all"
        />
        {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list -- 視聴ステータスは 5 件の固定値 */}
        {WATCH_STATUSES.map((status) => (
          <StatusFilterChip
            key={status}
            label={t(WATCH_STATUS_LABELS[status])}
            selected={filters.states.includes(status)}
            onPress={() => toggleStatus(status)}
            accessibilityLabel={t("{{label}}で絞り込む", {
              label: t(WATCH_STATUS_LABELS[status]),
            })}
            testID={`watch-history-status-chip-${status}`}
          />
        ))}
      </ScrollView>

      <View className="flex-row items-center justify-between">
        <TouchableOpacity
          className="flex-row items-center gap-1 py-1"
          hitSlop={8}
          onPress={onOpenSort}
          accessibilityRole="button"
          accessibilityLabel={t("並べ替え（現在：{{label}}）", {
            label: t(WATCH_HISTORY_SORT_LABELS[sortKey]),
          })}
          testID="watch-history-sort-button"
        >
          <Text variant="subhead" tone="secondary" className="font-medium">
            {t(WATCH_HISTORY_SORT_LABELS[sortKey])}
          </Text>
          <Ionicons name="swap-vertical" size={14} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          className="flex-row items-center gap-1 py-1"
          hitSlop={8}
          onPress={onOpenDecade}
          accessibilityRole="button"
          accessibilityLabel={
            decadeActive
              ? t("放送年代で絞り込む（現在：{{label}}）", {
                  label: decadeLabel,
                })
              : t("放送年代で絞り込む")
          }
          testID="watch-history-decade-button"
        >
          <Text
            variant="subhead"
            tone={decadeActive ? "primary" : "secondary"}
            className={decadeActive ? "font-semibold" : "font-medium"}
          >
            {decadeLabel}
          </Text>
          <Ionicons
            name="chevron-down"
            size={14}
            color={decadeActive ? colors.primary : colors.textMuted}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function StatusFilterChip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  testID: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className={`rounded-pill px-3 py-[7px] ${
        selected ? "bg-foreground" : "border border-border bg-surface"
      }`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      {...selectionAccessibilityProps(selected)}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {selected ? (
        <Text variant="subhead" className="font-semibold text-on-foreground">
          {label}
        </Text>
      ) : (
        <Text variant="subhead" tone="secondary" className="font-medium">
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
}

function WatchHistorySortSheet({
  sortKey,
  onSelect,
  onClose,
}: {
  sortKey: WatchHistorySortKey;
  onSelect: (key: WatchHistorySortKey) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <LibraryOptionSheet
      title={t("並べ替え")}
      closeAccessibilityLabel={t("並べ替えを閉じる")}
      testID="watch-history-sort-sheet"
      selectedValue={sortKey}
      options={WATCH_HISTORY_SORT_KEYS.map((key) => ({
        key,
        value: key,
        label: t(WATCH_HISTORY_SORT_LABELS[key]),
        accessibilityLabel: t("{{label}}で並べ替え", {
          label: t(WATCH_HISTORY_SORT_LABELS[key]),
        }),
        testID: `watch-history-sort-${key}`,
      }))}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}

function DecadeFilterSheet({
  decades,
  selectedDecade,
  onSelect,
  onClose,
}: {
  decades: WatchHistoryDecade[];
  selectedDecade: WatchHistoryDecade | null;
  onSelect: (decade: WatchHistoryDecade | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <LibraryOptionSheet
      title={t("放送年代")}
      closeAccessibilityLabel={t("放送年代の選択を閉じる")}
      testID="watch-history-decade-sheet"
      selectedValue={selectedDecade}
      options={[
        {
          key: "all",
          value: null,
          label: t("すべて"),
          accessibilityLabel: t("すべての放送年代"),
          testID: "watch-history-decade-option-all",
        },
        ...decades.map((decade) => ({
          key: String(decade),
          value: decade,
          label:
            decade === "unknown"
              ? t("年不明")
              : t("{{decade}}年代", { decade }),
          accessibilityLabel:
            decade === "unknown"
              ? t("放送年が未設定の作品")
              : t("{{decade}}年代で絞り込む", { decade }),
          testID: `watch-history-decade-option-${String(decade)}`,
        })),
      ]}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}

function StatusUndoToastLayer({
  toast,
  bottom,
  onUndo,
}: {
  toast: StatusUndoToast | null;
  bottom: number;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="watch-history-toast-layer"
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        zIndex: 20,
      }}
    >
      {toast ? (
        <View
          className="mx-4 mb-4 flex-row items-center rounded-card border border-border bg-surface px-4 py-3 shadow-floating"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text variant="subhead" className="flex-1">
            {t("{{title}}を「{{state}}」に変更しました", {
              title: toast.title,
              state: toast.toLabel,
            })}
          </Text>
          <TouchableOpacity
            onPress={onUndo}
            className="ml-3 py-1"
            accessibilityRole="button"
            accessibilityLabel={t("元に戻す")}
            testID="watch-history-status-undo"
          >
            <Text variant="label" tone="primary">
              {t("元に戻す")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

function watchHistoryRowContainerClass({
  isTableRow,
  isGrid,
  isFirst,
  isLast,
}: {
  isTableRow: boolean;
  isGrid: boolean;
  isFirst: boolean;
  isLast: boolean;
}): string {
  if (isTableRow) {
    return isLast
      ? "overflow-hidden bg-surface"
      : "overflow-hidden border-b border-border-muted bg-surface";
  }
  if (isGrid) {
    return "overflow-hidden rounded-card border border-border bg-surface";
  }
  return [
    "overflow-hidden border-x border-border bg-surface",
    isFirst ? "rounded-t-media border-t" : "",
    isLast ? "rounded-b-media border-b" : "border-b border-border-muted",
  ]
    .filter(Boolean)
    .join(" ");
}

function WatchHistoryTableRowContent({
  history,
  broadcastSeason,
  progressLabel,
  cardPressed,
  pillAnchorRef,
  onOpenStatusPicker,
}: {
  history: WatchHistoryItem;
  broadcastSeason: string;
  progressLabel: string | null;
  cardPressed: boolean;
  pillAnchorRef: RefObject<ViewInstance | null>;
  onOpenStatusPicker: () => void;
}) {
  return (
    <View
      pointerEvents="box-none"
      className="flex-row items-center gap-4 px-4 py-2.5"
      style={cardPressed ? rowStyles.pressed : undefined}
    >
      <View
        pointerEvents="none"
        className="min-w-0 flex-1 flex-row items-center gap-3"
      >
        <WorkThumbnail
          uri={history.hostedImageUrl}
          title={history.title}
          width={40}
          height={56}
          radius={6}
        />
        <Text
          variant="body"
          className="min-w-0 flex-1 font-semibold"
          numberOfLines={2}
        >
          {history.title}
        </Text>
      </View>
      <Text
        pointerEvents="none"
        variant="subhead"
        tone="muted"
        className="w-[88px]"
        numberOfLines={1}
      >
        {broadcastSeason || "—"}
      </Text>
      <Text
        pointerEvents="none"
        variant="subhead"
        tone={progressLabel ? "secondary" : "muted"}
        className="w-[88px]"
        numberOfLines={1}
        testID={`watch-history-progress-${history.annictWorkId}`}
      >
        {progressLabel ?? "—"}
      </Text>
      <View className="w-[116px] items-end">
        <CardPressableAction>
          <View ref={pillAnchorRef} collapsable={false}>
            <WatchStatusPill
              state={history.state}
              title={history.title}
              onPress={onOpenStatusPicker}
              testID={`watch-history-status-${history.annictWorkId}`}
            />
          </View>
        </CardPressableAction>
      </View>
    </View>
  );
}

function WatchHistoryCompactRowContent({
  history,
  meta,
  cardPressed,
  pillAnchorRef,
  onOpenStatusPicker,
}: {
  history: WatchHistoryItem;
  meta: string;
  cardPressed: boolean;
  pillAnchorRef: RefObject<ViewInstance | null>;
  onOpenStatusPicker: () => void;
}) {
  return (
    <View
      pointerEvents="box-none"
      className="flex-row items-center gap-3 px-3.5 py-2.5"
      style={cardPressed ? rowStyles.pressed : undefined}
    >
      <View pointerEvents="none">
        <WorkThumbnail
          uri={history.hostedImageUrl}
          title={history.title}
          width={40}
          height={56}
          radius={6}
        />
      </View>

      <View pointerEvents="none" className="min-w-0 flex-1 gap-0.5">
        <Text variant="body" className="font-semibold" numberOfLines={2}>
          {history.title}
        </Text>
        {meta ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>

      <CardPressableAction>
        <View ref={pillAnchorRef} collapsable={false}>
          <WatchStatusPill
            state={history.state}
            title={history.title}
            onPress={onOpenStatusPicker}
            testID={`watch-history-status-${history.annictWorkId}`}
          />
        </View>
      </CardPressableAction>
    </View>
  );
}

function WatchHistoryRow({
  history,
  progress,
  isGrid,
  isTableRow = false,
  columnWidth,
  isFirst,
  isLast,
  onStatusChange,
  onDelete,
  onOpenDetail,
}: {
  history: WatchHistoryItem;
  progress?: SeasonWatchingProgressItem | undefined;
  isGrid: boolean;
  isTableRow?: boolean;
  columnWidth: number;
  isFirst: boolean;
  isLast: boolean;
  onStatusChange: (next: WatchStatus, onSaved?: () => void) => void;
  onDelete: () => void;
  onOpenDetail: () => void;
}) {
  const { t, i18n } = useTranslation();
  const pillAnchorRef = useRef<ViewInstance>(null);
  const openDetailsAfterPickerClose = useRef(false);
  const [pickerMounted, setPickerMounted] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cardPressed, setCardPressed] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<SaveFeedbackState | null>(
    null,
  );

  const watchedStamp = useWatchedStampTrigger({
    currentState: history.state,
    feedback: savedFeedback,
    resetKey: history.annictWorkId,
  });

  const meta = [
    history.seasonYear != null ? String(history.seasonYear) : null,
    history.watchersCount != null
      ? formatCompactWatchers(history.watchersCount, i18n.language, t)
      : null,
  ]
    .filter((part): part is string => part != null)
    .join(" · ");

  function openStatusPicker() {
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
    onOpenDetail();
  }

  function selectStatus(state: WatchStatus) {
    watchedStamp.markStatusSelection(state, history.state);
    closeStatusPicker();
    setSavedFeedback(null);
    onStatusChange(state, () => setSavedFeedback("saved"));
  }

  function clearStatus() {
    watchedStamp.markStatusSelection(null, history.state);
    closeStatusPicker();
    onDelete();
  }

  function openDetailsFromPicker() {
    openDetailsAfterPickerClose.current = true;
    closeStatusPicker();
  }

  const containerClassName = watchHistoryRowContainerClass({
    isTableRow,
    isGrid,
    isFirst,
    isLast,
  });

  return (
    <>
      <View style={isGrid ? { width: columnWidth } : undefined}>
        <View
          className={containerClassName}
          testID={`watch-history-item-${history.annictWorkId}`}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onOpenDetail}
            onPressIn={() => setCardPressed(true)}
            onPressOut={() => setCardPressed(false)}
            accessibilityRole="button"
            accessibilityLabel={t("{{title}} の詳細を開く", {
              title: history.title,
            })}
            testID={`watch-history-detail-${history.annictWorkId}`}
          />
          {isTableRow ? (
            <WatchHistoryTableRowContent
              history={history}
              broadcastSeason={formatWorkSeason(history, t)}
              progressLabel={formatEpisodeProgress(progress, t)}
              cardPressed={cardPressed}
              pillAnchorRef={pillAnchorRef}
              onOpenStatusPicker={openStatusPicker}
            />
          ) : (
            <WatchHistoryCompactRowContent
              history={history}
              meta={meta}
              cardPressed={cardPressed}
              pillAnchorRef={pillAnchorRef}
              onOpenStatusPicker={openStatusPicker}
            />
          )}
          {watchedStamp.trigger > 0 ? (
            <WatchedStampOverlay
              key={watchedStamp.trigger}
              onDone={() => {
                watchedStamp.complete();
                setSavedFeedback(null);
              }}
              testID={`watch-history-watched-stamp-${history.annictWorkId}`}
            />
          ) : null}
        </View>
      </View>

      {pickerMounted ? (
        <WatchStatusPicker
          visible={pickerOpen}
          anchorRef={pillAnchorRef}
          work={history}
          currentState={history.state}
          onClose={closeStatusPicker}
          onClosed={handlePickerClosed}
          onSelect={selectStatus}
          onClear={clearStatus}
          onOpenDetails={openDetailsFromPicker}
          testID={`watch-history-status-picker-${history.annictWorkId}`}
        />
      ) : null}
    </>
  );
}

const rowStyles = StyleSheet.create({
  pressed: { opacity: 0.72 },
});
