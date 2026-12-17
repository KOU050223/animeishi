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
import { WorkListReportSheet } from "@mobile/features/work-lists/components/WorkListReportSheet";
import {
  usePublicWorkLists,
  useToggleWorkListLike,
  type PublicWorkListItem,
  type PublicWorkListSort,
} from "@mobile/features/work-lists/useWorkLists";
import { useReportWorkListFlow } from "@mobile/features/work-lists/useReportWorkListFlow";
import type { ReportReason } from "@mobile/features/users/useModeration";

export function DiscoverWorkLists({
  sort: controlledSort,
  onChangeSort,
}: {
  sort?: PublicWorkListSort;
  onChangeSort?: (next: PublicWorkListSort) => void;
} = {}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [localSort, setLocalSort] = useState<PublicWorkListSort>("likes");
  const sort = controlledSort ?? localSort;
  const setSort = onChangeSort ?? setLocalSort;
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicWorkListItem | null>(
    null,
  );
  const grid = useDiscoverGridLayout();

  const list = usePublicWorkLists(sort);
  const toggleLike = useToggleWorkListLike();
  const reportFlow = useReportWorkListFlow();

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

  function onPressLike(item: PublicWorkListItem) {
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
    <DiscoverListEmpty
      message={t("まだ公開されている作品リストはありません")}
    />
  );

  return (
    <View className="flex-1" testID="hiroba-discover-work-lists">
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={setSort}
        sortTestIdPrefix="hiroba-discover-sort"
      />
      <DiscoverFeedContainer
        isLoading={list.isLoading}
        showError={list.isError && items.length === 0}
        errorMessage={t("公開作品リストを取得できませんでした")}
        retryTestID="hiroba-discover-retry"
        onRetry={() => void list.refetch()}
      >
        <FlatList
          key={`public-work-lists-${grid.numColumns}`}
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
          testID="hiroba-discover-list"
          renderItem={({ item }) => (
            <PublicWorkListCard
              width={grid.columnWidth}
              item={item}
              isOwn={item.owner.userId === userId}
              likePending={toggleLike.isPending}
              onPress={() =>
                router.push({
                  pathname: "/public-work-list",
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

      <WorkListReportSheet
        visible={reportTarget !== null}
        pending={reportFlow.isPending}
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}

export function PublicWorkListCard({
  width,
  item,
  isOwn,
  likePending,
  onPress,
  onPressLike,
  onPressReport,
}: {
  width?: number | undefined;
  item: PublicWorkListItem;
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
      testID={`public-work-list-${item.id}`}
    >
      {/* カード本体は詳細画面へ遷移。サムネイル・いいね・通報は内側の
          個別ボタンなので、Web の <button> 入れ子を避ける CardPressable を
          使う。 */}
      <CardPressable
        onPress={onPress}
        accessibilityLabel={t("「{{title}}」を開く", { title: item.title })}
        testID={`public-work-list-open-${item.id}`}
      >
        {item.thumbnails.length > 0 ? (
          <View className="mb-3 flex-row gap-1.5 overflow-hidden rounded-control bg-surface-muted p-2.5">
            {item.thumbnails.map((thumb) => (
              <CardPressableAction key={thumb.annictWorkId}>
                <WorkDetailPressable work={thumb}>
                  <WorkThumbnail
                    uri={thumb.hostedImageUrl}
                    title={thumb.title}
                    width={thumbWidth}
                    height={thumbHeight}
                  />
                </WorkDetailPressable>
              </CardPressableAction>
            ))}
          </View>
        ) : null}
        <DiscoverCardMeta
          title={item.title}
          subtitle={t("作品リスト · {{username}}", {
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
          likeTestID={`work-list-like-${item.id}`}
          onPressLike={onPressLike}
          reportAccessibilityLabel={t("「{{name}}」を通報", {
            name: item.title,
          })}
          reportTestID={`work-list-report-${item.id}`}
          onPressReport={onPressReport}
        />
      </CardPressable>
    </View>
  );
}
