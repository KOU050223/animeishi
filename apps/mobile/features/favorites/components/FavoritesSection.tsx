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
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { Text } from "@mobile/components/ui/Text";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { useThemeColors } from "@mobile/lib/theme";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";

const PAGE_SIZE = 30;

export function FavoritesSection() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const router = useRouter();
  const openWork = useOpenWorkDetail();
  const [refreshing, setRefreshing] = useState(false);
  const [sortKey, setSortKey] = useState<FavoritesSortKey>("addedAt");
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);
  const { width } = useWindowDimensions();
  const grid = getFavoritesPosterGridLayout(width);

  const { data: favorites, isLoading, isError, refetch } = useFavorites();
  const remove = useRemoveFavorite();
  const insets = useSafeAreaInsets();

  const sorted = useMemo(
    () => sortFavorites(favorites ?? [], sortKey),
    [favorites, sortKey],
  );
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
          <View className="gap-3 pb-4" style={{ width: grid.contentWidth }}>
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
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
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
  const colors = useThemeColors();
  return (
    <BottomSheet
      visible
      onClose={onClose}
      scrimAccessibilityLabel={t("並べ替えを閉じる")}
      closeButtonAccessibilityLabel={t("並べ替えを閉じる")}
      testID="favorites-sort-sheet"
    >
      <View className="gap-2 px-5 pt-4 pb-8">
        <Text variant="headline" className="mb-1">
          {t("並べ替え")}
        </Text>
        <View className="overflow-hidden rounded-card border border-border bg-surface">
          {FAVORITES_SORT_KEYS.map((key, index) => {
            const active = sortKey === key;
            return (
              <TouchableOpacity
                key={key}
                className={`min-h-[50px] flex-row items-center justify-between px-4 ${
                  active ? "bg-primary-soft" : "bg-surface"
                }${index < FAVORITES_SORT_KEYS.length - 1 ? " border-b border-border-muted" : ""}`}
                onPress={() => onSelect(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                {...selectionAccessibilityProps(active)}
                accessibilityLabel={t("{{label}}で並べ替え", {
                  label: t(FAVORITES_SORT_LABELS[key]),
                })}
                testID={`favorites-sort-${key}`}
              >
                <Text
                  variant="body"
                  className={active ? "font-bold" : "font-medium"}
                >
                  {t(FAVORITES_SORT_LABELS[key])}
                </Text>
                {active ? (
                  <Ionicons name="checkmark" size={18} color={colors.primary} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}
