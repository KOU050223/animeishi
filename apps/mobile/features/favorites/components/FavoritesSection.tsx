import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  FlatList,
  Pressable,
  TouchableOpacity,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useFavorites,
  useRemoveFavorite,
} from "@mobile/features/favorites/useFavorites";
import type { FavoriteItem } from "@mobile/features/favorites/useFavorites";
import {
  FAVORITES_SORT_KEYS,
  FAVORITES_SORT_LABELS,
  getFavoritesPosterGridLayout,
  sortFavorites,
  type FavoritesSortKey,
} from "@mobile/features/favorites/favoritesSort";
import { useOpenWorkDetail } from "@mobile/features/works/workDetailContext";
import { alert, confirm } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";
import { Text } from "@mobile/components/ui/Text";
import { LibraryOptionSheet } from "@mobile/features/library/components/LibraryOptionSheet";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { useWorkLists } from "@mobile/features/work-lists/useWorkLists";
import { matchesWorkSearchQuery } from "@mobile/features/watch-history/watchHistoryStats";
import {
  getPosterGridColumns,
  useResponsiveLayout,
} from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";

const PAGE_SIZE = 30;

export function FavoritesSection({
  externalQuery,
}: {
  externalQuery?: string | undefined;
} = {}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const router = useRouter();
  const openWork = useOpenWorkDetail();
  const [refreshing, setRefreshing] = useState(false);
  const [sortKey, setSortKey] = useState<FavoritesSortKey>("addedAt");
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);
  const { width } = useWindowDimensions();
  const responsive = useResponsiveLayout();
  const mobileGrid = getFavoritesPosterGridLayout(width);
  const grid = responsive.showSidebar
    ? (() => {
        const numColumns = getPosterGridColumns(
          responsive.breakpoint,
          responsive.contentWidth,
        );
        const gap = responsive.isDesktop ? 20 : 14;
        const cellWidth = Math.floor(
          (responsive.contentWidth - gap * (numColumns - 1)) / numColumns,
        );
        return {
          numColumns,
          gap,
          contentWidth: responsive.contentWidth,
          cellWidth,
          posterHeight: Math.round(cellWidth * 1.4),
        };
      })()
    : mobileGrid;

  const { data: favorites, isLoading, isError, refetch } = useFavorites();
  const remove = useRemoveFavorite();
  const insets = useSafeAreaInsets();

  const sorted = useMemo(() => {
    const base = externalQuery?.trim()
      ? (favorites ?? []).filter((item) =>
          matchesWorkSearchQuery(item, externalQuery),
        )
      : (favorites ?? []);
    return sortFavorites(base, sortKey);
  }, [favorites, externalQuery, sortKey]);
  const displayed = sorted.slice(0, displayCount);

  async function onRefresh() {
    setRefreshing(true);
    await refetch().finally(() => setRefreshing(false));
  }

  function updateSort(next: FavoritesSortKey) {
    setSortKey(next);
    setDisplayCount(PAGE_SIZE);
  }

  function handleEndReached() {
    if (displayCount < sorted.length) {
      setDisplayCount((c) => Math.min(c + PAGE_SIZE, sorted.length));
    }
  }

  function confirmRemove(favorite: FavoriteItem) {
    confirm(
      t("推し登録を解除"),
      t("このアニメを推しから外しますか？"),
      () => {
        trackEvent(
          "favorite_toggle",
          trackEventAttributes({
            action: "remove",
          }),
        );
        // 呼び出し別コールバックは連続 mutate で前の呼び出し分が発火しない
        // ため、mutateAsync の promise で失敗を個別に拾う。
        void remove
          .mutateAsync(favorite.annictWorkId)
          .catch(() =>
            alert(
              t("推しを解除できませんでした"),
              t("推しの解除に失敗しました"),
              { okLabel: "OK" },
            ),
          );
      },
      {
        confirmLabel: t("解除"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  }

  if (isLoading) {
    return (
      <View className="flex-1 bg-background">
        <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
      </View>
    );
  }

  if (isError && !favorites) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text tone="danger" className="mb-4 text-center">
          {t("推しの取得に失敗しました")}
        </Text>
        <TouchableOpacity
          className="rounded-control bg-primary px-6 py-3"
          onPress={() => refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("推しを再取得")}
        >
          <Text variant="label" tone="onPrimary">
            {t("再試行")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        testID="favorites-list"
        // numColumns の途中変更は未対応なので、列数が変わるたびに再マウントする
        key={`favorites-${grid.numColumns}`}
        data={displayed}
        numColumns={grid.numColumns}
        keyExtractor={(item) => String(item.annictWorkId)}
        // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
        // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          alignItems: "center",
          paddingTop: 8,
          // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
          paddingBottom: 32 + insets.bottom,
        }}
        columnWrapperStyle={{
          width: grid.contentWidth,
          gap: grid.gap,
          justifyContent: "flex-start",
          marginBottom: 16,
        }}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View className="gap-4 pb-4" style={{ width: grid.contentWidth }}>
            {responsive.showSidebar ? (
              <FavoriteWorkListsStrip isDesktop={responsive.isDesktop} />
            ) : null}

            <View className="flex-row items-center justify-between">
              <Text
                variant="body"
                className="font-semibold"
                testID="favorites-count"
              >
                {t("推し {{count}} 作品", { count: sorted.length })}
              </Text>
              <TouchableOpacity
                className="flex-row items-center gap-1 py-1"
                hitSlop={8}
                onPress={() => setSortSheetOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t("推しを並べ替え（現在：{{label}}）", {
                  label: t(FAVORITES_SORT_LABELS[sortKey]),
                })}
                testID="favorites-sort-button"
              >
                <Ionicons
                  name="swap-vertical"
                  size={14}
                  color={colors.primary}
                />
                <Text variant="subhead" tone="primary">
                  {sortKey === "addedAt"
                    ? t("並べ替え")
                    : t(FAVORITES_SORT_LABELS[sortKey])}
                </Text>
              </TouchableOpacity>
            </View>

            {!responsive.showSidebar ? (
              <Pressable
                className="flex-row items-center gap-3 rounded-control border border-border bg-surface px-3.5 py-3"
                onPress={() => router.push("/work-lists")}
                accessibilityRole="button"
                accessibilityLabel={t("作品リストを開く")}
                testID="favorites-open-work-lists"
              >
                <Ionicons
                  name="list-outline"
                  size={20}
                  color={colors.primary}
                />
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text variant="body" className="font-semibold">
                    {t("作品リスト")}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {t("推しをテーマごとにまとめて名刺に載せる")}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textMuted}
                />
              </Pressable>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <FavoritePosterCard
            favorite={item}
            width={grid.cellWidth}
            posterHeight={grid.posterHeight}
            onPress={() => openWork(item)}
            onLongPress={() => confirmRemove(item)}
          />
        )}
        ListEmptyComponent={
          <View
            className="items-center justify-center py-16"
            style={{ width: grid.contentWidth }}
          >
            <Text tone="muted" className="text-center">
              {t("推しがありません。\nアニメ一覧から登録してください。")}
            </Text>
          </View>
        }
      />

      {sortSheetOpen ? (
        <FavoritesSortSheet
          sortKey={sortKey}
          onSelect={(key) => {
            updateSort(key);
            setSortSheetOpen(false);
          }}
          onClose={() => setSortSheetOpen(false)}
        />
      ) : null}
    </View>
  );
}

function FavoriteWorkListsStrip({ isDesktop }: { isDesktop: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data: workLists } = useWorkLists();
  const items = (workLists ?? []).slice(0, isDesktop ? 3 : 2);
  const totalCount = workLists?.length ?? 0;

  return (
    <View className="gap-3" testID="favorites-work-lists-strip">
      <View className="flex-row items-center justify-between gap-4">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="headline">{t("作品リスト")}</Text>
          <Text variant="caption" tone="muted">
            {t("推しをテーマごとにまとめて名刺に載せる")}
          </Text>
        </View>
        <View className="flex-row items-center gap-3">
          {totalCount > items.length ? (
            <Pressable
              onPress={() => router.push("/work-lists")}
              accessibilityRole="button"
              accessibilityLabel={t("作品リストを開く")}
              hitSlop={8}
            >
              <Text variant="subhead" tone="primary" className="font-medium">
                {t("すべて")}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.push("/work-list")}
            accessibilityRole="button"
            accessibilityLabel={t("新しいリストを作る")}
            testID="favorites-new-work-list"
            className="h-9 flex-row items-center gap-1 rounded-control border border-border bg-surface px-3"
          >
            <Ionicons name="add" size={16} color={colors.primary} />
            <Text variant="subhead" tone="primary" className="font-semibold">
              {t("新しいリスト")}
            </Text>
          </Pressable>
        </View>
      </View>

      {items.length > 0 ? (
        <View className="flex-row gap-4">
          {items.map((list) => (
            <Pressable
              key={list.id}
              onPress={() =>
                router.push({
                  pathname: "/work-list",
                  params: { id: String(list.id) },
                })
              }
              accessibilityRole="button"
              accessibilityLabel={t("作品リスト「{{title}}」を開く", {
                title: list.title,
              })}
              testID={`favorites-work-list-card-${list.id}`}
              className="min-w-0 flex-1 flex-row items-center gap-3 rounded-card border border-border bg-surface p-3"
            >
              <View className="h-12 w-12 shrink-0 items-center justify-center rounded-media bg-primary-soft">
                <Ionicons
                  name="list-outline"
                  size={20}
                  color={colors.primary}
                />
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <Text
                  variant="label"
                  className="font-semibold"
                  numberOfLines={1}
                >
                  {list.title}
                </Text>
                <View className="flex-row items-center gap-2">
                  <Text variant="caption" tone="muted">
                    {t("{{count}} 作品", { count: list.itemCount })}
                  </Text>
                  {list.isPublic ? (
                    <View className="rounded-pill bg-primary-soft px-2 py-0.5">
                      <Text
                        variant="caption2"
                        tone="primary"
                        className="font-medium"
                      >
                        {t("公開")}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <Pressable
          className="flex-row items-center gap-3 rounded-control border border-border bg-surface px-3.5 py-3"
          onPress={() => router.push("/work-lists")}
          accessibilityRole="button"
          accessibilityLabel={t("作品リストを開く")}
          testID="favorites-open-work-lists"
        >
          <Ionicons name="list-outline" size={20} color={colors.primary} />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="body" className="font-semibold">
              {t("作品リスト")}
            </Text>
            <Text variant="caption" tone="secondary">
              {t("推しをテーマごとにまとめて名刺に載せる")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      )}
    </View>
  );
}

function FavoritePosterCard({
  favorite,
  width,
  posterHeight,
  onPress,
  onLongPress,
}: {
  favorite: FavoriteItem;
  width: number;
  posterHeight: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      style={{ width }}
      className="gap-1.5"
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{title}} の詳細を開く", {
        title: favorite.title,
      })}
      accessibilityHint={t("長押しで推しから解除")}
      testID={`favorite-item-${favorite.annictWorkId}`}
    >
      <WorkThumbnail
        uri={favorite.hostedImageUrl}
        title={favorite.title}
        width={width}
        height={posterHeight}
        radius={12}
      />
      <Text variant="subhead" className="font-semibold" numberOfLines={3}>
        {favorite.title}
      </Text>
    </TouchableOpacity>
  );
}

function FavoritesSortSheet({
  sortKey,
  onSelect,
  onClose,
}: {
  sortKey: FavoritesSortKey;
  onSelect: (key: FavoritesSortKey) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <LibraryOptionSheet
      title={t("並べ替え")}
      closeAccessibilityLabel={t("並べ替えを閉じる")}
      testID="favorites-sort-sheet"
      selectedValue={sortKey}
      options={FAVORITES_SORT_KEYS.map((key) => ({
        key,
        value: key,
        label: t(FAVORITES_SORT_LABELS[key]),
        accessibilityLabel: t("{{label}}で並べ替え", {
          label: t(FAVORITES_SORT_LABELS[key]),
        }),
        testID: `favorites-sort-${key}`,
      }))}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}
