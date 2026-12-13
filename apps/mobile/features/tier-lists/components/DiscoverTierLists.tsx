import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@mobile/components/ui";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import {
  CardPressable,
  CardPressableAction,
} from "@mobile/components/ui/card-pressable";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useThemeColors } from "@mobile/lib/theme";
import {
  usePublicTierLists,
  useToggleTierListLike,
  type PublicTierListItem,
  type PublicTierListsSort,
} from "@mobile/features/tier-lists/usePublicTierLists";
import { useReportTierListFlow } from "@mobile/features/tier-lists/useReportTierListFlow";
import { TIER_KIND_LABELS } from "@mobile/features/tier-lists/useMergedTierLists";
import type { ReportReason } from "@mobile/features/users/useModeration";
import { DiscoverReportSheet } from "@mobile/components/hiroba/DiscoverReportSheet";

export function DiscoverTierLists() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useAuth();
  const [sort, setSort] = useState<PublicTierListsSort>("likes");
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicTierListItem | null>(
    null,
  );

  const list = usePublicTierLists(sort);
  const toggleLike = useToggleTierListLike();
  const reportFlow = useReportTierListFlow();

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

  function onPressLike(item: PublicTierListItem) {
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
      id: target.id,
      ownerUserId: target.owner.userId,
      ownerUsername: target.owner.username,
      reason,
    });
  }

  return (
    <View className="flex-1" testID="hiroba-discover-tier-lists">
      <SegmentedControl
        items={[
          {
            label: t("いいね順"),
            active: sort === "likes",
            onPress: () => setSort("likes"),
            testID: "hiroba-tier-sort-likes",
          },
          {
            label: t("新着順"),
            active: sort === "new",
            onPress: () => setSort("new"),
            testID: "hiroba-tier-sort-new",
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
            {t("公開 tier 表を取得できませんでした")}
          </Text>
          <TouchableOpacity
            className="rounded-lg bg-indigo-600 px-6 py-3"
            onPress={() => void list.refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("再読み込み")}
            testID="hiroba-tier-retry"
          >
            <Text className="font-semibold text-white">{t("再読み込み")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.id)}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
          // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            gap: 12,
            paddingHorizontal: 16,
            // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
            paddingBottom: 32 + insets.bottom,
            paddingTop: 8,
          }}
          testID="hiroba-tier-list"
          renderItem={({ item }) => (
            <PublicTierListCard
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
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Text className="text-center text-muted">
                {t("まだ公開されている tier 表はありません")}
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
        title={t("この Tier 表を通報")}
        testIdPrefix="tier-list-report"
        onSelect={onSelectReason}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}

function PublicTierListCard({
  item,
  isOwn,
  likePending,
  onPress,
  onPressLike,
  onPressReport,
}: {
  item: PublicTierListItem;
  isOwn: boolean;
  likePending: boolean;
  onPress: () => void;
  onPressLike: () => void;
  onPressReport: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <View
      className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800"
      testID={`public-tier-list-${item.kind}-${item.id}`}
    >
      <CardPressable
        onPress={onPress}
        accessibilityLabel={t("「{{title}}」を開く", { title: item.title })}
        testID={`public-tier-list-open-${item.kind}-${item.id}`}
      >
        {item.thumbnails.length > 0 ? (
          <View className="mb-2 flex-row gap-1.5">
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
                      width={40}
                      height={56}
                    />
                  </WorkDetailPressable>
                </CardPressableAction>
              ) : (
                <WorkThumbnail
                  key={thumb.url}
                  uri={thumb.url}
                  title={thumb.label}
                  width={40}
                  height={56}
                />
              ),
            )}
          </View>
        ) : null}
        <Text className="text-sm font-medium text-foreground" numberOfLines={2}>
          {item.title}
        </Text>
        <Text className="mt-0.5 text-xs text-muted">
          {t(TIER_KIND_LABELS[item.kind])} ・ {item.owner.username} ・{" "}
          {t("{{count}} アイテム", { count: item.itemCount })}
        </Text>
      </CardPressable>
      <View className="mt-2 flex-row items-center justify-between">
        <TouchableOpacity
          className="flex-row items-center gap-1 rounded-md px-1.5 py-1"
          onPress={onPressLike}
          disabled={isOwn || likePending}
          accessibilityRole="button"
          accessibilityLabel={
            item.likedByMe
              ? t("「{{title}}」のいいねを取り消す", { title: item.title })
              : t("「{{title}}」にいいね", { title: item.title })
          }
          accessibilityState={{ disabled: isOwn || likePending }}
          testID={`tier-list-like-${item.kind}-${item.id}`}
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
            accessibilityLabel={t("「{{name}}」を通報", { name: item.title })}
            testID={`tier-list-report-${item.kind}-${item.id}`}
          >
            <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
            <Text className="text-xs text-muted">{t("通報")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
