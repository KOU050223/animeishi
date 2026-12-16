import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import {
  DiscoverHeader,
  type DiscoverSort,
} from "@mobile/components/hiroba/DiscoverHeader";
import { DiscoverReportSheet } from "@mobile/components/hiroba/DiscoverReportSheet";
import {
  DiscoverFeedContainer,
  DiscoverListEmpty,
  DiscoverListFooter,
} from "@mobile/components/hiroba/DiscoverFeedContainer";
import { useDiscoverGridLayout } from "@mobile/components/hiroba/discoverGrid";
import { showDiscoverLikeError } from "@mobile/components/hiroba/discoverFeedUtils";
import {
  mergeDiscoverItems,
  sumDiscoverTotalCounts,
  type DiscoverAllItem,
} from "@mobile/components/hiroba/discoverAllUtils";
import { PublicWorkListCard } from "@mobile/features/work-lists/components/DiscoverWorkLists";
import { WorkListReportSheet } from "@mobile/features/work-lists/components/WorkListReportSheet";
import {
  usePublicWorkLists,
  useToggleWorkListLike,
  type PublicWorkListItem,
} from "@mobile/features/work-lists/useWorkLists";
import { useReportWorkListFlow } from "@mobile/features/work-lists/useReportWorkListFlow";
import { PublicTierListCard } from "@mobile/features/tier-lists/components/DiscoverTierLists";
import {
  usePublicTierLists,
  useToggleTierListLike,
  type PublicTierListItem,
} from "@mobile/features/tier-lists/usePublicTierLists";
import { useReportTierListFlow } from "@mobile/features/tier-lists/useReportTierListFlow";
import { PublicUserCard } from "@mobile/features/users/components/DiscoverUsers";
import {
  usePublicUsers,
  useToggleUserLike,
  type PublicUserItem,
} from "@mobile/features/users/usePublicUsers";
import { useReportUserFlow } from "@mobile/features/users/useReportUserFlow";
import type { ReportReason } from "@mobile/features/users/useModeration";

type ReportTarget =
  | { kind: "work-list"; item: PublicWorkListItem }
  | { kind: "tier-list"; item: PublicTierListItem }
  | { kind: "user"; item: PublicUserItem };

function firstPageTotal(
  pages:
    | readonly { items: readonly unknown[]; totalCount?: number }[]
    | undefined,
  loadedCount: number,
): number | null {
  const first = pages?.[0];
  if (!first) return null;
  return first.totalCount ?? loadedCount;
}

function useDiscoverAllFeed(sort: DiscoverSort) {
  const workLists = usePublicWorkLists(sort);
  const tierLists = usePublicTierLists(sort);
  const users = usePublicUsers(sort);

  const workListItems = useMemo(
    () => workLists.data?.pages.flatMap((page) => page.items) ?? [],
    [workLists.data],
  );
  const tierListItems = useMemo(
    () => tierLists.data?.pages.flatMap((page) => page.items) ?? [],
    [tierLists.data],
  );
  const userItems = useMemo(
    () => users.data?.pages.flatMap((page) => page.items) ?? [],
    [users.data],
  );

  const items = useMemo(
    () => mergeDiscoverItems(workListItems, tierListItems, userItems, sort),
    [workListItems, tierListItems, userItems, sort],
  );

  const isLoading =
    workLists.isLoading && tierLists.isLoading && users.isLoading;
  const anyLoading =
    workLists.isLoading || tierLists.isLoading || users.isLoading;
  const isError =
    workLists.isError &&
    tierLists.isError &&
    users.isError &&
    items.length === 0;
  const isFetchingNextPage =
    workLists.isFetchingNextPage ||
    tierLists.isFetchingNextPage ||
    users.isFetchingNextPage;

  const totalCount =
    anyLoading || isError
      ? null
      : sumDiscoverTotalCounts([
          firstPageTotal(workLists.data?.pages, workListItems.length),
          firstPageTotal(tierLists.data?.pages, tierListItems.length),
          firstPageTotal(users.data?.pages, userItems.length),
        ]);

  function refetchAll() {
    return Promise.all([
      workLists.refetch(),
      tierLists.refetch(),
      users.refetch(),
    ]);
  }

  function fetchNextPages() {
    for (const query of [workLists, tierLists, users]) {
      if (query.hasNextPage && !query.isFetchingNextPage) {
        void query.fetchNextPage();
      }
    }
  }

  return {
    items,
    totalCount,
    isLoading,
    isError,
    isFetchingNextPage,
    refetchAll,
    fetchNextPages,
  };
}

export function DiscoverAll({
  sort,
  onChangeSort,
}: {
  sort: DiscoverSort;
  onChangeSort: (next: DiscoverSort) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { userId } = useAuth();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const grid = useDiscoverGridLayout();
  const feed = useDiscoverAllFeed(sort);
  const toggleWorkListLike = useToggleWorkListLike();
  const toggleTierListLike = useToggleTierListLike();
  const toggleUserLike = useToggleUserLike();

  const onLikeError = (error: unknown) => showDiscoverLikeError(t, error);

  function onRefresh() {
    setRefreshing(true);
    void feed.refetchAll().finally(() => setRefreshing(false));
  }

  const emptyComponent = (
    <DiscoverListEmpty message={t("まだ公開されている投稿はありません")} />
  );

  return (
    <View className="flex-1" testID="hiroba-discover-all">
      <DiscoverHeader
        totalCount={feed.totalCount}
        sort={sort}
        onChangeSort={onChangeSort}
        sortTestIdPrefix="hiroba-discover-sort"
      />
      <DiscoverFeedContainer
        isLoading={feed.isLoading}
        showError={feed.isError}
        errorMessage={t("公開一覧を取得できませんでした")}
        retryTestID="hiroba-discover-retry"
        onRetry={() => void feed.refetchAll()}
      >
        <FlatList
          key={`discover-all-${grid.numColumns}`}
          data={feed.items}
          numColumns={grid.numColumns}
          keyExtractor={(entry) => entry.key}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onEndReached={feed.fetchNextPages}
          onEndReachedThreshold={0.5}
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
          testID="hiroba-discover-all-list"
          renderItem={({ item }) => (
            <DiscoverAllRow
              width={grid.columnWidth}
              entry={item}
              userId={userId}
              router={router}
              workListLikePending={toggleWorkListLike.isPending}
              tierListLikePending={toggleTierListLike.isPending}
              userLikePending={toggleUserLike.isPending}
              onLikeWorkList={(target) =>
                toggleWorkListLike.mutate(
                  { id: target.id, like: !target.likedByMe },
                  { onError: onLikeError },
                )
              }
              onLikeTierList={(target) =>
                toggleTierListLike.mutate(
                  { id: target.id, like: !target.likedByMe },
                  { onError: onLikeError },
                )
              }
              onLikeUser={(target) =>
                toggleUserLike.mutate(
                  { id: target.id, like: !target.likedByMe },
                  { onError: onLikeError },
                )
              }
              onReport={setReportTarget}
            />
          )}
          ListEmptyComponent={emptyComponent}
          ListFooterComponent={
            feed.isFetchingNextPage ? <DiscoverListFooter /> : undefined
          }
        />
      </DiscoverFeedContainer>

      <DiscoverAllReportSheets
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}

function DiscoverAllRow({
  width,
  entry,
  userId,
  router,
  workListLikePending,
  tierListLikePending,
  userLikePending,
  onLikeWorkList,
  onLikeTierList,
  onLikeUser,
  onReport,
}: {
  width?: number | undefined;
  entry: DiscoverAllItem;
  userId: string | null | undefined;
  router: ReturnType<typeof useRouter>;
  workListLikePending: boolean;
  tierListLikePending: boolean;
  userLikePending: boolean;
  onLikeWorkList: (item: PublicWorkListItem) => void;
  onLikeTierList: (item: PublicTierListItem) => void;
  onLikeUser: (item: PublicUserItem) => void;
  onReport: (target: ReportTarget) => void;
}) {
  if (entry.kind === "work-list") {
    const item = entry.item;
    return (
      <PublicWorkListCard
        width={width}
        item={item}
        isOwn={item.owner.userId === userId}
        likePending={workListLikePending}
        onPress={() =>
          router.push({
            pathname: "/public-work-list",
            params: { id: String(item.id) },
          })
        }
        onPressLike={() => onLikeWorkList(item)}
        onPressReport={() => onReport({ kind: "work-list", item })}
      />
    );
  }
  if (entry.kind === "tier-list") {
    const item = entry.item;
    return (
      <PublicTierListCard
        width={width}
        item={item}
        isOwn={item.owner.userId === userId}
        likePending={tierListLikePending}
        onPress={() =>
          router.push({
            pathname: "/public-tier-list",
            params: { id: String(item.id) },
          })
        }
        onPressLike={() => onLikeTierList(item)}
        onPressReport={() => onReport({ kind: "tier-list", item })}
      />
    );
  }
  const item = entry.item;
  return (
    <PublicUserCard
      width={width}
      item={item}
      isOwn={item.id === userId}
      likePending={userLikePending}
      onPress={() =>
        router.push({
          pathname: "/user/[uid]",
          params: { uid: item.id },
        })
      }
      onPressLike={() => onLikeUser(item)}
      onPressReport={() => onReport({ kind: "user", item })}
    />
  );
}

function DiscoverAllReportSheets({
  target,
  onClose,
}: {
  target: ReportTarget | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const workListReportFlow = useReportWorkListFlow();
  const tierListReportFlow = useReportTierListFlow();
  const userReportFlow = useReportUserFlow();

  function onSelectReason(reason: ReportReason) {
    const current = target;
    onClose();
    if (!current) return;
    if (current.kind === "work-list") {
      workListReportFlow.submit({
        id: current.item.id,
        ownerUserId: current.item.owner.userId,
        ownerUsername: current.item.owner.username,
        reason,
      });
    } else if (current.kind === "tier-list") {
      tierListReportFlow.submit({
        id: current.item.id,
        ownerUserId: current.item.owner.userId,
        ownerUsername: current.item.owner.username,
        reason,
      });
    } else {
      userReportFlow.submit({
        userId: current.item.id,
        username: current.item.username,
        reason,
      });
    }
  }

  return (
    <>
      <WorkListReportSheet
        visible={target?.kind === "work-list"}
        pending={workListReportFlow.isPending}
        onSelect={onSelectReason}
        onClose={onClose}
      />
      <DiscoverReportSheet
        visible={target?.kind === "tier-list"}
        pending={tierListReportFlow.isPending}
        title={t("この Tier 表を通報")}
        testIdPrefix="tier-list-report"
        onSelect={onSelectReason}
        onClose={onClose}
      />
      <DiscoverReportSheet
        visible={target?.kind === "user"}
        pending={userReportFlow.isPending}
        title={t("このユーザーを通報")}
        testIdPrefix="discover-user-report"
        onSelect={onSelectReason}
        onClose={onClose}
      />
    </>
  );
}
