import { useState } from "react";
import { FlatList, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import {
  CardPressable,
  CardPressableAction,
} from "@mobile/components/ui/card-pressable";
import { DiscoverHeader } from "@mobile/components/hiroba/DiscoverHeader";
import { DiscoverCardMeta } from "@mobile/components/hiroba/DiscoverCardMeta";
import {
  DiscoverFeedContainer,
  DiscoverListEmpty,
  DiscoverListFooter,
} from "@mobile/components/hiroba/DiscoverFeedContainer";
import { useDiscoverGridLayout } from "@mobile/components/hiroba/discoverGrid";
import {
  resolveDiscoverTotalCount,
  showDiscoverLikeError,
} from "@mobile/components/hiroba/discoverFeedUtils";
import {
  usePublicTierLists,
  useToggleTierListLike,
  type PublicTierListItem,
  type PublicTierListsSort,
} from "@mobile/features/tier-lists/usePublicTierLists";
import { useReportTierListFlow } from "@mobile/features/tier-lists/useReportTierListFlow";
import type { ReportReason } from "@mobile/features/users/useModeration";
import { DiscoverReportSheet } from "@mobile/components/hiroba/DiscoverReportSheet";

export function DiscoverTierLists({
  sort: controlledSort,
  onChangeSort,
}: {
  sort?: PublicTierListsSort;
  onChangeSort?: (next: PublicTierListsSort) => void;
} = {}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [localSort, setLocalSort] = useState<PublicTierListsSort>("likes");
  const sort = controlledSort ?? localSort;
  const setSort = onChangeSort ?? setLocalSort;
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicTierListItem | null>(
    null,
  );
  const grid = useDiscoverGridLayout();

  const list = usePublicTierLists(sort);
  const toggleLike = useToggleTierListLike();
  const reportFlow = useReportTierListFlow();

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const totalCount = resolveDiscoverTotalCount({
    isLoading: list.isLoading,
    isError: list.isError,
    itemCount: items.length,
    firstPageTotal: list.data?.pages[0]?.totalCount,
    hasData: list.data?.pages[0] != null,
  });

  function onRefresh() {
    setRefreshing(true);
    void list.refetch().finally(() => setRefreshing(false));
  }

  function onEndReached() {
    if (list.hasNextPage && !list.isFetchingNextPage) {
      void list.fetchNextPage();
    }
  }

  function onPressLike(item: PublicTierListItem) {
    toggleLike.mutate(
      { id: item.id, like: !item.likedByMe },
      { onError: (error) => showDiscoverLikeError(t, error) },
    );
  }

  function onSelectReason(reason: ReportReason) {
    const target = reportTarget;
    setReportTarget(null);
    if (!target) return;
    reportFlow.submit({
      id: target.id,
      ownerUserId: target.owner.userId,
      ownerUsername: target.owner.username,
      reason,
    });
  }

  const emptyComponent = (
    <DiscoverListEmpty message={t("まだ公開されている tier 表はありません")} />
  );

  return (
    <View className="flex-1" testID="hiroba-discover-tier-lists">
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={setSort}
        sortTestIdPrefix="hiroba-tier-sort"
      />
      <DiscoverFeedContainer
        isLoading={list.isLoading}
        showError={list.isError && items.length === 0}
        errorMessage={t("公開 tier 表を取得できませんでした")}
        retryTestID="hiroba-tier-retry"
        onRetry={() => void list.refetch()}
      >
        <FlatList
          key={`public-tier-lists-${grid.numColumns}`}
          data={items}
          numColumns={grid.numColumns}
          keyExtractor={(item) => String(item.id)}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
          // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            gap: grid.isGrid ? grid.gap : 12,
            paddingHorizontal: grid.showSidebar ? 0 : 16,
            // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
            paddingBottom: 32 + insets.bottom,
            paddingTop: 4,
            ...(grid.showSidebar ? { alignItems: "center" as const } : null),
          }}
          columnWrapperStyle={
            grid.isGrid
              ? {
                  width: grid.contentWidth,
                  gap: grid.gap,
                  justifyContent: "flex-start",
                  alignItems: "flex-start",
                }
              : undefined
          }
          testID="hiroba-tier-list"
          renderItem={({ item }) => (
            <PublicTierListCard
              width={grid.columnWidth}
              item={item}
              isOwn={item.owner.userId === userId}
              likePending={toggleLike.isPending}
              onPress={() =>
                router.push({
                  pathname: "/public-tier-list",
                  params: { id: String(item.id) },
                })
              }
              onPressLike={() => onPressLike(item)}
              onPressReport={() => setReportTarget(item)}
            />
          )}
          ListEmptyComponent={emptyComponent}
          ListFooterComponent={
            list.isFetchingNextPage ? <DiscoverListFooter /> : undefined
          }
        />
      </DiscoverFeedContainer>

      <DiscoverReportSheet
        visible={reportTarget !== null}
        pending={reportFlow.isPending}
        title={t("この Tier 表を通報")}
        testIdPrefix="tier-list-report"
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}

export function PublicTierListCard({
  width,
  item,
  isOwn,
  likePending,
  onPress,
  onPressLike,
  onPressReport,
}: {
  width?: number | undefined;
  item: PublicTierListItem;
  isOwn: boolean;
  likePending: boolean;
  onPress: () => void;
  onPressLike: () => void;
  onPressReport: () => void;
}) {
  const { t } = useTranslation();
  const thumbWidth = width !== undefined ? 46 : 52;
  const thumbHeight = width !== undefined ? 64 : 72;
  return (
    <View
      className="rounded-sheet border border-border bg-surface p-3.5"
      style={width === undefined ? undefined : { width }}
      testID={`public-tier-list-${item.kind}-${item.id}`}
    >
      <CardPressable
        onPress={onPress}
        accessibilityLabel={t("「{{title}}」を開く", { title: item.title })}
        testID={`public-tier-list-open-${item.kind}-${item.id}`}
      >
        {item.thumbnails.length > 0 ? (
          <View className="mb-3 flex-row gap-1.5 overflow-hidden rounded-control bg-surface-muted p-2.5">
            {[
              ...new Map(
                item.thumbnails.map((thumb) => [thumb.url, thumb]),
              ).values(),
            ].map((thumb) =>
              thumb.annictWorkId ? (
                <CardPressableAction key={thumb.url}>
                  <WorkDetailPressable
                    work={{
                      annictWorkId: thumb.annictWorkId,
                      title: thumb.label,
                      hostedImageUrl: thumb.url,
                    }}
                  >
                    <WorkThumbnail
                      uri={thumb.url}
                      title={thumb.label}
                      width={thumbWidth}
                      height={thumbHeight}
                    />
                  </WorkDetailPressable>
                </CardPressableAction>
              ) : (
                <WorkThumbnail
                  key={thumb.url}
                  uri={thumb.url}
                  title={thumb.label}
                  width={thumbWidth}
                  height={thumbHeight}
                />
              ),
            )}
          </View>
        ) : null}
        <DiscoverCardMeta
          title={item.title}
          subtitle={t("Tier 表 · {{username}}", {
            username: item.owner.username,
          })}
          ownerUsername={item.owner.username}
          ownerProfileImageUrl={item.owner.profileImageUrl}
          likeCount={item.likeCount}
          likedByMe={item.likedByMe}
          isOwn={isOwn}
          likePending={likePending}
          likeAccessibilityLabel={
            item.likedByMe
              ? t("「{{title}}」のいいねを取り消す", { title: item.title })
              : t("「{{title}}」にいいね", { title: item.title })
          }
          likeTestID={`tier-list-like-${item.kind}-${item.id}`}
          onPressLike={onPressLike}
          reportAccessibilityLabel={t("「{{name}}」を通報", {
            name: item.title,
          })}
          reportTestID={`tier-list-report-${item.kind}-${item.id}`}
          onPressReport={onPressReport}
        />
      </CardPressable>
    </View>
  );
}
