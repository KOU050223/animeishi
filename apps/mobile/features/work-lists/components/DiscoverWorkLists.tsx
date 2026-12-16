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
import { WorkListReportSheet } from "@mobile/features/work-lists/components/WorkListReportSheet";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useThemeColors } from "@mobile/lib/theme";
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
  const colors = useThemeColors();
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

  const list = usePublicWorkLists(sort);
  const toggleLike = useToggleWorkListLike();
  const reportFlow = useReportWorkListFlow();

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

  function onPressLike(item: PublicWorkListItem) {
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
    <View className="flex-1" testID="hiroba-discover-work-lists">
      <DiscoverHeader
        totalCount={totalCount}
        sort={sort}
        onChangeSort={setSort}
        sortTestIdPrefix="hiroba-discover-sort"
      />
      {list.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : list.isError && items.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text tone="muted" className="mb-4 text-center">
            {t("公開作品リストを取得できませんでした")}
          </Text>
          <TouchableOpacity
            className="rounded-control bg-primary px-6 py-3"
            onPress={() => void list.refetch()}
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
          testID="hiroba-discover-list"
          renderItem={({ item }) => (
            <PublicWorkListCard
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
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Text tone="muted" className="text-center">
                {t("まだ公開されている作品リストはありません")}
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
  item,
  isOwn,
  likePending,
  onPress,
  onPressLike,
  onPressReport,
}: {
  item: PublicWorkListItem;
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
          <View className="mb-3 flex-row gap-1.5 rounded-control bg-surface-muted p-2.5">
            {item.thumbnails.map((thumb) => (
              <CardPressableAction key={thumb.annictWorkId}>
                <WorkDetailPressable work={thumb}>
                  <WorkThumbnail
                    uri={thumb.hostedImageUrl}
                    title={thumb.title}
                    width={52}
                    height={72}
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
