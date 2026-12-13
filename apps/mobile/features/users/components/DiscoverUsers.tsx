import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@mobile/components/ui";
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

export function DiscoverUsers() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [sort, setSort] = useState<PublicUsersSort>("likes");
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicUserItem | null>(null);
  const { width } = useWindowDimensions();
  const grid = getRowListGridLayout(width);
  const isGrid = grid.numColumns > 1;

  const list = usePublicUsers(sort);
  const toggleLike = useToggleUserLike();
  const reportFlow = useReportUserFlow();

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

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
      <SegmentedControl
        items={[
          {
            label: t("いいね順"),
            active: sort === "likes",
            onPress: () => setSort("likes"),
            testID: "hiroba-user-sort-likes",
          },
          {
            label: t("新着順"),
            active: sort === "new",
            onPress: () => setSort("new"),
            testID: "hiroba-user-sort-new",
          },
        ]}
      />
      {list.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : list.isError && items.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="mb-4 text-center text-muted">
            {t("公開名刺を取得できませんでした")}
          </Text>
          <TouchableOpacity
            className="rounded-lg bg-indigo-600 px-6 py-3"
            onPress={() => void list.refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("再読み込み")}
            testID="hiroba-user-retry"
          >
            <Text className="font-semibold text-white">{t("再読み込み")}</Text>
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
              paddingTop: 8,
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
              <Text className="text-center text-muted">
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

function PublicUserCard({
  width,
  item,
  isOwn,
  likePending,
  onPress,
  onPressLike,
  onPressReport,
}: {
  width: number | undefined;
  item: PublicUserItem;
  isOwn: boolean;
  likePending: boolean;
  onPress: () => void;
  onPressLike: () => void;
  onPressReport: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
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
      className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800"
      style={width === undefined ? undefined : { width }}
      testID={`public-user-${item.id}`}
    >
      <TouchableOpacity
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("「{{name}}」の名刺を開く", {
          name: item.username,
        })}
        testID={`public-user-open-${item.id}`}
      >
        <MeishiSnapshotImage
          uri={item.meishiSnapshotUrl}
          testID={`public-user-snapshot-${item.id}`}
          fallback={fallbackCard}
        />
      </TouchableOpacity>
      {item.genres.length > 0 ? (
        <Text
          className="mt-1.5 text-xs text-muted"
          numberOfLines={1}
          testID={`public-user-genres-${item.id}`}
        >
          {item.genres.join("・")}
        </Text>
      ) : null}
      <View className="mt-2 flex-row items-center justify-between">
        <TouchableOpacity
          className="flex-row items-center gap-1 rounded-md px-1.5 py-1"
          onPress={onPressLike}
          disabled={isOwn || likePending}
          accessibilityRole="button"
          accessibilityLabel={
            item.likedByMe
              ? t("「{{username}}」の名刺へのいいねを取り消す", {
                  username: item.username,
                })
              : t("「{{username}}」の名刺にいいね", { username: item.username })
          }
          accessibilityState={{ disabled: isOwn || likePending }}
          testID={`public-user-like-${item.id}`}
        >
          <Ionicons
            name={item.likedByMe ? "heart" : "heart-outline"}
            size={18}
            color={
              isOwn
                ? colors.border
                : item.likedByMe
                  ? colors.danger
                  : colors.textMuted
            }
          />
          <Text
            className={`text-sm font-medium ${
              item.likedByMe ? "text-danger" : "text-muted"
            }`}
          >
            {item.likeCount}
          </Text>
        </TouchableOpacity>
        {!isOwn ? (
          <TouchableOpacity
            className="flex-row items-center gap-1 rounded-md px-1.5 py-1"
            onPress={onPressReport}
            accessibilityRole="button"
            accessibilityLabel={t("「{{name}}」を通報", {
              name: item.username,
            })}
            testID={`public-user-report-${item.id}`}
          >
            <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
            <Text className="text-xs text-muted">{t("通報")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
