import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { Text } from "@mobile/components/ui";
import { CardPressable } from "@mobile/components/ui/card-pressable";
import { DiscoverHeader } from "@mobile/components/hiroba/DiscoverHeader";
import { DiscoverCardMeta } from "@mobile/components/hiroba/DiscoverCardMeta";
import {
  GRID_GAP,
  getRowListGridLayout,
} from "@mobile/components/anime-list/animeListUtils";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import { MeishiSnapshotImage } from "@mobile/features/meishi/components/MeishiSnapshotImage";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useThemeColors } from "@mobile/lib/theme";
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
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [localSort, setLocalSort] = useState<PublicUsersSort>("likes");
  const sort = controlledSort ?? localSort;
  const setSort = onChangeSort ?? setLocalSort;
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicUserItem | null>(null);
  const { width } = useWindowDimensions();
  const grid = getRowListGridLayout(width);
  const isGrid = grid.numColumns > 1;

  const list = usePublicUsers(sort);
  const toggleLike = useToggleUserLike();
  const reportFlow = useReportUserFlow();

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const firstPage = list.data?.pages[0];
  const totalCount =
    list.isLoading || (list.isError && items.length === 0)
      ? null
      : firstPage
        ? (firstPage.totalCount ?? items.length)
        : null;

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
      {
        onError: (e) =>
          alert(
            t("いいねできませんでした"),
            e instanceof ApiRequestError
              ? t(e.message, { defaultValue: e.message })
              : t("いいねの更新に失敗しました"),
            {
              okLabel: "OK",
            },
          ),
      },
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

  return (
    <View className="flex-1" testID="hiroba-discover-users">
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={setSort}
        sortTestIdPrefix="hiroba-user-sort"
      />
      {list.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : list.isError && items.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text tone="muted" className="mb-4 text-center">
            {t("公開名刺を取得できませんでした")}
          </Text>
          <TouchableOpacity
            className="rounded-control bg-primary px-6 py-3"
            onPress={() => void list.refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("再読み込み")}
            testID="hiroba-user-retry"
          >
            <Text tone="onPrimary" className="font-semibold">
              {t("再読み込み")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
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
              gap: 12,
              paddingHorizontal: 16,
              // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
              paddingBottom: 32 + insets.bottom,
              paddingTop: 4,
            },
            isGrid && { paddingHorizontal: 0, alignItems: "center" },
          ]}
          columnWrapperStyle={
            isGrid ? { width: grid.contentWidth, gap: GRID_GAP } : undefined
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
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Text tone="muted" className="text-center">
                {t("まだ公開されている名刺はありません")}
              </Text>
            </View>
          }
          ListFooterComponent={
            list.isFetchingNextPage ? (
              <View className="py-4">
                <ActivityIndicator color={colors.primaryText} />
              </View>
            ) : undefined
          }
        />
      )}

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
