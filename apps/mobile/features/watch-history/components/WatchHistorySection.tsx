import { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import {
  useWatchHistory,
  useUpsertWatchHistory,
  useDeleteWatchHistory,
  WATCH_STATUS_LABELS,
} from "@mobile/features/watch-history/useWatchHistory";
import type {
  WatchHistoryItem,
  UpsertWatchHistoryError,
} from "@mobile/features/watch-history/useWatchHistory";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { ApiRequestError } from "@mobile/lib/apiError";
import { alert, confirm } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";
import { useDanimeImportEnabled } from "@mobile/lib/featureFlags/useDanimeImportEnabled";
import { useAnnictConnection } from "@mobile/features/annict";
import { AnnictSoftGate } from "@mobile/features/annict/components/AnnictSoftGate";
import { WatchHistoryShareSection } from "@mobile/features/watch-history/components/WatchHistoryShareSection";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { MenuPicker } from "@mobile/components/ui/menu-picker";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { FavoriteButton } from "@mobile/features/favorites/components/FavoriteButton";
import { AnimeWorkDetailSheet } from "@mobile/features/works/components/AnimeWorkDetailSheet";
import type { WorkDetailSheetTarget } from "@mobile/features/works/components/AnimeWorkDetailSheet";
import {
  AddToWorkListButton,
  AddToWorkListSheet,
} from "@mobile/features/work-lists/components";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import {
  GRID_GAP,
  getRowListGridLayout,
} from "@mobile/components/anime-list/animeListUtils";
import {
  NO_WATCH_HISTORY_FILTERS,
  WATCH_HISTORY_SORT_KEYS,
  WATCH_HISTORY_SORT_LABELS,
  collectWatchHistoryDecades,
  filterWatchHistory,
  isWatchHistoryFilterActive,
  sortWatchHistory,
} from "@mobile/features/watch-history/watchHistorySortFilter";
import type {
  WatchHistoryDecade,
  WatchHistoryFilters,
  WatchHistorySortKey,
} from "@mobile/features/watch-history/watchHistorySortFilter";

const WATCH_STATUSES = [
  "WATCHING",
  "WATCHED",
  "ON_HOLD",
  "STOP_WATCHING",
  "WANNA_WATCH",
] as const;

type WatchStatus = (typeof WATCH_STATUSES)[number];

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

type StatusUndoToast = {
  annictWorkId: number;
  title: string;
  previousState: WatchStatus;
  toLabel: string;
};

function useWatchHistoryMutations(histories: WatchHistoryItem[]) {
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

  function changeStatus(item: WatchHistoryItem, next: WatchStatus) {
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
    const current = histories.find(
      (h) => h.annictWorkId === toast.annictWorkId,
    )?.state;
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

export function WatchHistorySection() {
  const { t } = useTranslation();
  const { isConnected, isLoading: isConnectionLoading } = useAnnictConnection();
  const { data: histories, isLoading, isError, refetch } = useWatchHistory();
  const view = useWatchHistoryView();

  if (isConnectionLoading || (isConnected && isLoading)) {
    return (
      <View className="flex-1 bg-white dark:bg-slate-900">
        <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
      </View>
    );
  }

  if (!isConnected) {
    return (
      <View className="flex-1 bg-white dark:bg-slate-900">
        <AnnictSoftGate
          description="視聴履歴を表示するには Annict との連携が必要です。連携すると、Annict の視聴記録がアニメ名刺に反映されます。"
          surface="watch_history"
          testID="watch-history-soft-gate"
        />
      </View>
    );
  }

  if (isError && !histories) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-slate-900 px-8">
        <Text className="text-danger text-center mb-4">
          {t("視聴履歴の取得に失敗しました")}
        </Text>
        <TouchableOpacity
          className="bg-indigo-600 rounded-lg px-6 py-3"
          onPress={() => refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("視聴履歴を再取得")}
        >
          <Text className="text-white font-semibold">{t("再試行")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <WatchHistoryList
      histories={histories ?? []}
      refetch={refetch}
      view={view}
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
  refetch,
  view,
}: {
  histories: WatchHistoryItem[];
  refetch: () => Promise<unknown>;
  view: ReturnType<typeof useWatchHistoryView>;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [listTarget, setListTarget] = useState<WatchHistoryItem | null>(null);
  const [detailWork, setDetailWork] = useState<WatchHistoryItem | null>(null);
  const { sortKey, setSortKey, filters, setFilters } = view;
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const mutations = useWatchHistoryMutations(histories);
  const { width } = useWindowDimensions();
  const grid = getRowListGridLayout(width);
  const isGrid = grid.numColumns > 1;

  const favoriteIds = useFavoriteIds();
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

  const filterActive = isWatchHistoryFilterActive(filters);
  const visible = sortWatchHistory(
    filterWatchHistory(histories, filters),
    sortKey,
  );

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

  const separator = (
    <View
      style={{ height: 1 }}
      className="mx-4 bg-slate-100 dark:bg-slate-800"
    />
  );

  return (
    <View className="flex-1 bg-white dark:bg-slate-900">
      <FlatList
        testID="watch-history-list"
        // numColumns の途中変更は未対応なので、列数が変わるたびに再マウントする
        // （アニメ一覧と同じ対処）。
        key={`watch-history-${grid.numColumns}`}
        data={visible}
        numColumns={grid.numColumns}
        keyExtractor={(item) => String(item.annictWorkId)}
        // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
        // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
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
              }
            : undefined
        }
        refreshing={refreshing}
        onRefresh={() => refreshWatchHistory(setRefreshing, refetch)}
        // 件数・共有 URL・ソート/絞り込みはヘッダーとして一覧と一緒に流す
        // （issue #470）。要素として渡し、コンポーネント関数の再生成による
        // リマウント（スクロール位置リセット）を避ける。
        ListHeaderComponent=<WatchHistoryListHeader
          contentWidth={isGrid ? grid.contentWidth : undefined}
          visibleCount={visible.length}
          totalCount={histories.length}
          filterActive={filterActive}
          sortKey={sortKey}
          onChangeSort={setSortKey}
          onOpenFilter={() => setFilterSheetOpen(true)}
        />
        ItemSeparatorComponent={isGrid ? undefined : () => separator}
        renderItem={({ item }) => (
          <View style={isGrid ? { width: grid.columnWidth } : undefined}>
            <WatchHistoryRow
              history={item}
              onStatusChange={(next) => mutations.changeStatus(item, next)}
              onDelete={() => mutations.confirmDelete(item.annictWorkId)}
              isFavorite={favoriteIds.has(item.annictWorkId)}
              favoriteDisabled={isTogglingFavorite}
              onToggleFavorite={() => toggleFavorite(item.annictWorkId)}
              onAddToList={() => setListTarget(item)}
              onOpenDetail={() => setDetailWork(item)}
            />
            {isGrid ? separator : null}
          </View>
        )}
        ListEmptyComponent={
          <View className="items-center justify-center py-16">
            <Text className="text-muted text-center">
              {histories.length > 0 && filterActive
                ? t("絞り込み条件に一致する履歴がありません。")
                : t("視聴履歴がありません。\nアニメ一覧から追加してください。")}
            </Text>
          </View>
        }
      />

      {filterSheetOpen && (
        <FilterSheet
          decades={collectWatchHistoryDecades(histories)}
          filters={filters}
          onChange={setFilters}
          onClose={() => setFilterSheetOpen(false)}
        />
      )}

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

function WatchHistoryListHeader({
  contentWidth,
  visibleCount,
  totalCount,
  filterActive,
  sortKey,
  onChangeSort,
  onOpenFilter,
}: {
  contentWidth: number | undefined;
  visibleCount: number;
  totalCount: number;
  filterActive: boolean;
  sortKey: WatchHistorySortKey;
  onChangeSort: (key: WatchHistorySortKey) => void;
  onOpenFilter: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const danimeImportEnabled = useDanimeImportEnabled();
  return (
    <View
      style={
        contentWidth !== undefined
          ? { width: contentWidth, alignSelf: "center" }
          : undefined
      }
    >
      <View className="px-4 pt-1 pb-3 flex-row items-center justify-between">
        <Text className="text-xs text-muted">
          {filterActive
            ? t("{{visible}} / {{total}} 件", {
                visible: visibleCount,
                total: totalCount,
              })
            : t("{{count}} 件", { count: totalCount })}
        </Text>
        {danimeImportEnabled && (
          <TouchableOpacity
            className="bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3 py-1.5"
            onPress={() => router.push("/danime-import")}
            accessibilityRole="button"
            accessibilityLabel={t("dアニメストアからインポート")}
            testID="danime-import-button"
          >
            <Text className="text-xs text-primary-text font-medium">
              {t("dアニメからインポート")}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <WatchHistoryShareSection />

      {/* ソート切り替えチップ + 絞り込み導線（issue #345）。
          絞り込みの選択自体は下のボトムシートで行う。
          react-native-web の ScrollView は flexGrow/flexShrink が 1 既定で、
          兄弟要素に押されて高さが潰れうるため明示的に無効化する（#371）。 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        className="px-4 pb-2"
        contentContainerStyle={{ gap: 8 }}
        testID="watch-history-sort-row"
      >
        {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list -- 並び替えキーは数件の固定値 */}
        {WATCH_HISTORY_SORT_KEYS.map((key) => (
          <SelectChip
            key={key}
            label={t(WATCH_HISTORY_SORT_LABELS[key])}
            selected={sortKey === key}
            onPress={() => onChangeSort(key)}
            accessibilityLabel={t("{{label}}で並べ替え", {
              label: t(WATCH_HISTORY_SORT_LABELS[key]),
            })}
            testID={`watch-history-sort-${key}`}
          />
        ))}
        <FilterOpenChip
          label={t("絞り込み")}
          active={filterActive}
          onPress={onOpenFilter}
          accessibilityLabel={
            filterActive
              ? t("視聴履歴を絞り込む（適用中）")
              : t("視聴履歴を絞り込む")
          }
          testID="watch-history-filter-button"
        />
      </ScrollView>
    </View>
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
          className="mx-4 mb-4 flex-row items-center rounded-lg bg-slate-800 px-4 py-3 shadow-md dark:bg-slate-700"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text className="flex-1 text-sm text-white">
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
            <Text className="text-sm font-semibold text-indigo-300">
              {t("元に戻す")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

function SelectChip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className={`px-3 py-1.5 rounded-full border ${
        selected
          ? "border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-950"
          : "border-slate-200 bg-white dark:border-slate-600 dark:bg-slate-800"
      }`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      {...selectionAccessibilityProps(selected)}
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
    >
      <Text
        className={`text-xs font-medium ${
          selected ? "text-primary-text" : "text-muted"
        }`}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function FilterOpenChip({
  label,
  active,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className={`px-3 py-1.5 rounded-full border ${
        active
          ? "border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-950"
          : "border-slate-200 bg-white dark:border-slate-600 dark:bg-slate-800"
      }`}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
    >
      <Text
        className={`text-xs font-medium ${
          active ? "text-primary-text" : "text-muted"
        }`}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function FilterSheet({
  decades,
  filters,
  onChange,
  onClose,
}: {
  decades: WatchHistoryDecade[];
  filters: WatchHistoryFilters;
  onChange: (next: WatchHistoryFilters) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toggleState = (state: WatchStatus) =>
    onChange({
      ...filters,
      states: filters.states.includes(state)
        ? filters.states.filter((s) => s !== state)
        : [...filters.states, state],
    });

  return (
    <BottomSheet
      visible
      onClose={onClose}
      scrimAccessibilityLabel={t("絞り込みを閉じる")}
      testID="watch-history-filter-sheet"
    >
      <View className="px-6 pt-6 pb-10">
        <Text className="text-lg font-bold text-foreground mb-5">
          {t("絞り込み")}
        </Text>

        <Text className="text-sm font-medium text-secondary mb-2">
          {t("放送年代")}
        </Text>
        <View className="flex-row flex-wrap gap-2 mb-5">
          <SelectChip
            label={t("すべて")}
            selected={filters.decade === null}
            onPress={() => onChange({ ...filters, decade: null })}
            accessibilityLabel={t("すべての放送年代")}
          />
          {decades.map((decade) => (
            <SelectChip
              key={String(decade)}
              label={
                decade === "unknown"
                  ? t("年不明")
                  : t("{{decade}}年代", { decade })
              }
              selected={filters.decade === decade}
              onPress={() => onChange({ ...filters, decade })}
              accessibilityLabel={
                decade === "unknown"
                  ? t("放送年が未設定の作品")
                  : t("{{decade}}年代で絞り込む", { decade })
              }
            />
          ))}
        </View>

        <Text className="text-sm font-medium text-secondary mb-2">
          {t("視聴状態")}
        </Text>
        <View className="flex-row flex-wrap gap-2 mb-6">
          {WATCH_STATUSES.map((s) => (
            <SelectChip
              key={s}
              label={t(WATCH_STATUS_LABELS[s])}
              selected={filters.states.includes(s)}
              onPress={() => toggleState(s)}
              accessibilityLabel={t("{{label}}で絞り込む", {
                label: t(WATCH_STATUS_LABELS[s]),
              })}
            />
          ))}
        </View>
        <Text className="text-xs text-muted mb-5">
          {t("視聴状態を未選択にするとすべての状態を表示します")}
        </Text>

        <View className="flex-row gap-3">
          <TouchableOpacity
            className="flex-1 border border-slate-200 dark:border-slate-600 rounded-xl py-3 items-center"
            onPress={() => onChange(NO_WATCH_HISTORY_FILTERS)}
            accessibilityRole="button"
            accessibilityLabel={t("絞り込みをリセット")}
          >
            <Text className="text-secondary font-medium">{t("リセット")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="flex-1 bg-indigo-600 rounded-xl py-3 items-center"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("絞り込みを適用")}
          >
            <Text className="text-white font-semibold">
              {t("絞り込みを適用")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </BottomSheet>
  );
}

function WatchHistoryRow({
  history,
  onStatusChange,
  onDelete,
  isFavorite,
  favoriteDisabled,
  onToggleFavorite,
  onAddToList,
  onOpenDetail,
}: {
  history: WatchHistoryItem;
  onStatusChange: (next: WatchStatus) => void;
  onDelete: () => void;
  isFavorite: boolean;
  favoriteDisabled: boolean;
  onToggleFavorite: () => void;
  onAddToList: () => void;
  onOpenDetail: () => void;
}) {
  const { t, i18n } = useTranslation();

  const meta = [
    history.seasonYear != null
      ? t("{{year}}年", { year: history.seasonYear })
      : null,
    history.watchersCount != null
      ? t("視聴者 {{countText}}人", {
          count: history.watchersCount,
          countText: history.watchersCount.toLocaleString(i18n.language),
        })
      : null,
  ]
    .filter((part): part is string => part != null)
    .join(" ・ ");

  return (
    <View
      className="flex-row px-4 py-3 gap-3"
      testID={`watch-history-item-${history.annictWorkId}`}
    >
      <TouchableOpacity
        onPress={onOpenDetail}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}} の詳細を開く", {
          title: history.title,
        })}
        testID={`watch-history-detail-thumb-${history.annictWorkId}`}
      >
        <WorkThumbnail uri={history.hostedImageUrl} title={history.title} />
      </TouchableOpacity>

      <View className="flex-1">
        <TouchableOpacity
          onPress={onOpenDetail}
          accessibilityRole="button"
          accessibilityLabel={t("{{title}} の詳細を開く", {
            title: history.title,
          })}
          testID={`watch-history-detail-title-${history.annictWorkId}`}
        >
          <Text className="text-foreground font-medium" numberOfLines={2}>
            {history.title}
          </Text>
        </TouchableOpacity>
        <View className="flex-row items-center gap-2 mt-1 flex-wrap">
          <MenuPicker
            testID={`watch-history-status-${history.annictWorkId}`}
            accessibilityLabel={t("{{title}}の視聴ステータスを変更", {
              title: history.title,
            })}
            title={t("視聴ステータスを変更")}
            closeAccessibilityLabel={t("視聴ステータスの選択を閉じる")}
            selectedValue={history.state}
            options={WATCH_STATUSES.map((s) => ({
              label: t(WATCH_STATUS_LABELS[s]),
              value: s,
              accessibilityLabel: t("{{state}}に変更", {
                state: t(WATCH_STATUS_LABELS[s]),
              }),
            }))}
            onValueChange={onStatusChange}
          />
          {meta ? <Text className="text-xs text-muted">{meta}</Text> : null}
        </View>
        <View className="flex-row items-center gap-2 mt-2">
          <FavoriteButton
            isFavorite={isFavorite}
            disabled={favoriteDisabled}
            onPress={onToggleFavorite}
            title={history.title}
          />
          <AddToWorkListButton
            onPress={onAddToList}
            title={history.title}
            testID={`watch-history-add-to-list-${history.annictWorkId}`}
          />
          <TouchableOpacity
            onPress={onDelete}
            className="bg-red-50 dark:bg-red-950 rounded-lg px-3 py-1.5"
            accessibilityRole="button"
            accessibilityLabel={t("{{title}} の視聴履歴を削除", {
              title: history.title,
            })}
          >
            <Text className="text-xs text-danger">{t("削除")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
