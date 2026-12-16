import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { Text } from "@mobile/components/ui";
import {
  DiscoverHeader,
  type DiscoverSort,
} from "@mobile/components/hiroba/DiscoverHeader";
import { DiscoverReportSheet } from "@mobile/components/hiroba/DiscoverReportSheet";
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
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useThemeColors } from "@mobile/lib/theme";

type ReportTarget =
  | { kind: "work-list"; item: PublicWorkListItem }
  | { kind: "tier-list"; item: PublicTierListItem }
  | { kind: "user"; item: PublicUserItem };

export function DiscoverAll({
  sort,
  onChangeSort,
}: {
  sort: DiscoverSort;
  onChangeSort: (next: DiscoverSort) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const workLists = usePublicWorkLists(sort);
  const tierLists = usePublicTierLists(sort);
  const users = usePublicUsers(sort);

  const toggleWorkListLike = useToggleWorkListLike();
  const toggleTierListLike = useToggleTierListLike();
  const toggleUserLike = useToggleUserLike();

  const workListReportFlow = useReportWorkListFlow();
  const tierListReportFlow = useReportTierListFlow();
  const userReportFlow = useReportUserFlow();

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
  const isError =
    workLists.isError &&
    tierLists.isError &&
    users.isError &&
    items.length === 0;
  const isFetchingNextPage =
    workLists.isFetchingNextPage ||
    tierLists.isFetchingNextPage ||
    users.isFetchingNextPage;

  const workTotal = workLists.data?.pages[0]
    ? (workLists.data.pages[0].totalCount ?? workListItems.length)
    : null;
  const tierTotal = tierLists.data?.pages[0]
    ? (tierLists.data.pages[0].totalCount ?? tierListItems.length)
    : null;
  const userTotal = users.data?.pages[0]
    ? (users.data.pages[0].totalCount ?? userItems.length)
    : null;
  const anyLoading =
    workLists.isLoading || tierLists.isLoading || users.isLoading;
  const totalCount =
    anyLoading || isError
      ? null
      : sumDiscoverTotalCounts([workTotal, tierTotal, userTotal]);

  function onRefresh() {
    setRefreshing(true);
    void Promise.all([
      workLists.refetch(),
      tierLists.refetch(),
      users.refetch(),
    ]).finally(() => setRefreshing(false));
  }

  function onEndReached() {
    if (workLists.hasNextPage && !workLists.isFetchingNextPage) {
      void workLists.fetchNextPage();
    }
    if (tierLists.hasNextPage && !tierLists.isFetchingNextPage) {
      void tierLists.fetchNextPage();
    }
    if (users.hasNextPage && !users.isFetchingNextPage) {
      void users.fetchNextPage();
    }
  }

  const handleLikeError = (e: unknown) =>
    alert(
      t("いいねできませんでした"),
      e instanceof ApiRequestError
        ? t(e.message, { defaultValue: e.message })
        : t("いいねの更新に失敗しました"),
      { okLabel: "OK" },
    );

  function onSelectReason(reason: ReportReason) {
    const target = reportTarget;
    setReportTarget(null);
    if (!target) return;
    if (target.kind === "work-list") {
      workListReportFlow.submit({
        id: target.item.id,
        ownerUserId: target.item.owner.userId,
        ownerUsername: target.item.owner.username,
        reason,
      });
    } else if (target.kind === "tier-list") {
      tierListReportFlow.submit({
        id: target.item.id,
        ownerUserId: target.item.owner.userId,
        ownerUsername: target.item.owner.username,
        reason,
      });
    } else {
      userReportFlow.submit({
        userId: target.item.id,
        username: target.item.username,
        reason,
      });
    }
  }

  const renderEntry = ({ item: entry }: { item: DiscoverAllItem }) => {
    if (entry.kind === "work-list") {
      const item = entry.item;
      return (
        <PublicWorkListCard
          item={item}
          isOwn={item.owner.userId === userId}
          likePending={toggleWorkListLike.isPending}
          onPress={() =>
            router.push({
              pathname: "/public-work-list",
              params: { id: String(item.id) },
            })
          }
          onPressLike={() =>
            toggleWorkListLike.mutate(
              { id: item.id, like: !item.likedByMe },
              { onError: handleLikeError },
            )
          }
          onPressReport={() => setReportTarget({ kind: "work-list", item })}
        />
      );
    }
    if (entry.kind === "tier-list") {
      const item = entry.item;
      return (
        <PublicTierListCard
          item={item}
          isOwn={item.owner.userId === userId}
          likePending={toggleTierListLike.isPending}
          onPress={() =>
            router.push({
              pathname: "/public-tier-list",
              params: { id: String(item.id) },
            })
          }
          onPressLike={() =>
            toggleTierListLike.mutate(
              { id: item.id, like: !item.likedByMe },
              { onError: handleLikeError },
            )
          }
          onPressReport={() => setReportTarget({ kind: "tier-list", item })}
        />
      );
    }
    const item = entry.item;
    return (
      <PublicUserCard
        item={item}
        isOwn={item.id === userId}
        likePending={toggleUserLike.isPending}
        onPress={() =>
          router.push({
            pathname: "/user/[uid]",
            params: { uid: item.id },
          })
        }
        onPressLike={() =>
          toggleUserLike.mutate(
            { id: item.id, like: !item.likedByMe },
            { onError: handleLikeError },
          )
        }
        onPressReport={() => setReportTarget({ kind: "user", item })}
      />
    );
  };

  return (
    <View className="flex-1" testID="hiroba-discover-all">
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={onChangeSort}
        sortTestIdPrefix="hiroba-discover-sort"
      />
      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : isError ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text tone="muted" className="mb-4 text-center">
            {t("公開一覧を取得できませんでした")}
          </Text>
          <TouchableOpacity
            className="rounded-control bg-primary px-6 py-3"
            onPress={() => {
              void workLists.refetch();
              void tierLists.refetch();
              void users.refetch();
            }}
            accessibilityRole="button"
            accessibilityLabel={t("再読み込み")}
            testID="hiroba-discover-retry"
          >
            <Text tone="onPrimary" className="font-semibold">
              {t("再読み込み")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(entry) => entry.key}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            gap: 12,
            paddingHorizontal: 16,
            // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
            paddingBottom: 32 + insets.bottom,
            paddingTop: 4,
          }}
          testID="hiroba-discover-all-list"
          renderItem={renderEntry}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Text tone="muted" className="text-center">
                {t("まだ公開されている投稿はありません")}
              </Text>
            </View>
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <View className="py-4">
                <ActivityIndicator color={colors.primaryText} />
              </View>
            ) : undefined
          }
        />
      )}

      <WorkListReportSheet
        visible={reportTarget?.kind === "work-list"}
        pending={workListReportFlow.isPending}
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
      <DiscoverReportSheet
        visible={reportTarget?.kind === "tier-list"}
        pending={tierListReportFlow.isPending}
        title={t("この Tier 表を通報")}
        testIdPrefix="tier-list-report"
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
      <DiscoverReportSheet
        visible={reportTarget?.kind === "user"}
        pending={userReportFlow.isPending}
        title={t("このユーザーを通報")}
        testIdPrefix="discover-user-report"
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}
