import { useState } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { CardPressable } from "@mobile/components/ui/card-pressable";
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
  GRID_GAP,
  getRowListGridLayout,
} from "@mobile/components/anime-list/animeListUtils";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import { MeishiSnapshotImage } from "@mobile/features/meishi/components/MeishiSnapshotImage";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import {
  usePublicUsers,
  useToggleUserLike,
  type PublicUserItem,
  type PublicUsersSort,
} from "@mobile/features/users/usePublicUsers";
import { useReportUserFlow } from "@mobile/features/users/useReportUserFlow";
import type { ReportReason } from "@mobile/features/users/useModeration";
import { DiscoverReportSheet } from "@mobile/components/hiroba/DiscoverReportSheet";

export function DiscoverUsers({
  sort: controlledSort,
  onChangeSort,
}: {
  sort?: PublicUsersSort;
  onChangeSort?: (next: PublicUsersSort) => void;
} = {}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [localSort, setLocalSort] = useState<PublicUsersSort>("likes");
  const sort = controlledSort ?? localSort;
  const setSort = onChangeSort ?? setLocalSort;
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicUserItem | null>(null);
  const { width } = useWindowDimensions();
  const discoverGrid = useDiscoverGridLayout();
  const fallbackGrid = getRowListGridLayout(width);
  const grid = discoverGrid.showSidebar
    ? {
        numColumns: discoverGrid.numColumns,
        contentWidth: discoverGrid.contentWidth,
        columnWidth: discoverGrid.columnWidth ?? discoverGrid.contentWidth,
        gap: discoverGrid.gap,
      }
    : { ...fallbackGrid, gap: GRID_GAP };
  const isGrid = grid.numColumns > 1;

  const list = usePublicUsers(sort);
  const toggleLike = useToggleUserLike();
  const reportFlow = useReportUserFlow();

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

  function onPressLike(item: PublicUserItem) {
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
      userId: target.id,
      username: target.username,
      reason,
    });
  }

  const emptyComponent = (
    <DiscoverListEmpty message={t("まだ公開されている名刺はありません")} />
  );

  return (
    <View className="flex-1" testID="hiroba-discover-users">
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={setSort}
        sortTestIdPrefix="hiroba-user-sort"
      />
      <DiscoverFeedContainer
        isLoading={list.isLoading}
        showError={list.isError && items.length === 0}
        errorMessage={t("公開名刺を取得できませんでした")}
        retryTestID="hiroba-user-retry"
        onRetry={() => void list.refetch()}
      >
        <FlatList
          // numColumns の途中変更は未対応なので、列数が変わるたびに再マウントする
          key={`public-users-${grid.numColumns}`}
          data={items}
          numColumns={grid.numColumns}
          keyExtractor={(item) => item.id}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
          // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[
            {
              gap: isGrid ? grid.gap : 12,
              paddingHorizontal: 16,
              // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
              paddingBottom: 32 + insets.bottom,
              paddingTop: 4,
            },
            (isGrid || discoverGrid.showSidebar) && {
              paddingHorizontal: 0,
              alignItems: "center",
            },
          ]}
          columnWrapperStyle={
            isGrid
              ? {
                  width: grid.contentWidth,
                  gap: grid.gap,
                  justifyContent: "flex-start",
                  alignItems: "flex-start",
                }
              : undefined
          }
          testID="hiroba-user-list"
          renderItem={({ item }) => (
            <PublicUserCard
              width={isGrid ? grid.columnWidth : undefined}
              item={item}
              isOwn={item.id === userId}
              likePending={toggleLike.isPending}
              onPress={() =>
                router.push({
                  pathname: "/user/[uid]",
                  params: { uid: item.id },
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
        title={t("このユーザーを通報")}
        testIdPrefix="discover-user-report"
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}

export function PublicUserCard({
  width,
  item,
  isOwn,
  likePending,
  onPress,
  onPressLike,
  onPressReport,
}: {
  width?: number | undefined;
  item: PublicUserItem;
  isOwn: boolean;
  likePending: boolean;
  onPress: () => void;
  onPressLike: () => void;
  onPressReport: () => void;
}) {
  const { t } = useTranslation();
  const fallbackCard = (
    <MeishiCard
      username={item.username}
      bio={item.bio}
      favoriteQuote={item.favoriteQuote}
      profileImageUrl={item.profileImageUrl}
      profileUrl={buildProfileUrl(item.id)}
      profileOnly
      hideUnsetFields
    />
  );
  return (
    <View
      className="rounded-sheet border border-border bg-surface p-3.5"
      style={width === undefined ? undefined : { width }}
      testID={`public-user-${item.id}`}
    >
      <CardPressable
        onPress={onPress}
        accessibilityLabel={t("「{{name}}」の名刺を開く", {
          name: item.username,
        })}
        testID={`public-user-open-${item.id}`}
      >
        <View className="mb-3">
          <MeishiSnapshotImage
            uri={item.meishiSnapshotUrl}
            testID={`public-user-snapshot-${item.id}`}
            fallback={fallbackCard}
          />
        </View>
        <DiscoverCardMeta
          title={t("{{username}}の名刺", { username: item.username })}
          subtitle={t("名刺 · {{username}}", { username: item.username })}
          ownerUsername={item.username}
          ownerProfileImageUrl={item.profileImageUrl}
          likeCount={item.likeCount}
          likedByMe={item.likedByMe}
          isOwn={isOwn}
          likePending={likePending}
          likeAccessibilityLabel={
            item.likedByMe
              ? t("「{{username}}」の名刺へのいいねを取り消す", {
                  username: item.username,
                })
              : t("「{{username}}」の名刺にいいね", {
                  username: item.username,
                })
          }
          likeTestID={`public-user-like-${item.id}`}
          onPressLike={onPressLike}
          reportAccessibilityLabel={t("「{{name}}」を通報", {
            name: item.username,
          })}
          reportTestID={`public-user-report-${item.id}`}
          onPressReport={onPressReport}
        />
      </CardPressable>
    </View>
  );
}
