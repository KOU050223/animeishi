import { useState } from "react";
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
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import {
  CardPressable,
  CardPressableAction,
} from "@mobile/components/ui/card-pressable";
import { DiscoverHeader } from "@mobile/components/hiroba/DiscoverHeader";
import { DiscoverCardMeta } from "@mobile/components/hiroba/DiscoverCardMeta";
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
  const colors = useThemeColors();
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

  const list = usePublicTierLists(sort);
  const toggleLike = useToggleTierListLike();
  const reportFlow = useReportTierListFlow();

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
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={setSort}
        sortTestIdPrefix="hiroba-tier-sort"
      />
      {list.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : list.isError && items.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text tone="muted" className="mb-4 text-center">
            {t("公開 tier 表を取得できませんでした")}
          </Text>
          <TouchableOpacity
            className="rounded-control bg-primary px-6 py-3"
            onPress={() => void list.refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("再読み込み")}
            testID="hiroba-tier-retry"
          >
            <Text tone="onPrimary" className="font-semibold">
              {t("再読み込み")}
            </Text>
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
            paddingTop: 4,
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
              <Text tone="muted" className="text-center">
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

export function PublicTierListCard({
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
  return (
    <View
      className="rounded-sheet border border-border bg-surface p-3.5"
      testID={`public-tier-list-${item.kind}-${item.id}`}
    >
      <CardPressable
        onPress={onPress}
        accessibilityLabel={t("「{{title}}」を開く", { title: item.title })}
        testID={`public-tier-list-open-${item.kind}-${item.id}`}
      >
        {item.thumbnails.length > 0 ? (
          <View className="mb-3 flex-row gap-1.5 rounded-control bg-surface-muted p-2.5">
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
                      width={52}
                      height={72}
                    />
                  </WorkDetailPressable>
                </CardPressableAction>
              ) : (
                <WorkThumbnail
                  key={thumb.url}
                  uri={thumb.url}
                  title={thumb.label}
                  width={52}
                  height={72}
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
