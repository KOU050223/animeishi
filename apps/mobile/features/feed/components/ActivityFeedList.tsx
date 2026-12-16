import { useState } from "react";
import type { ComponentType, ReactElement } from "react";
import {
  View,
  Image,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useActivityFeed } from "@mobile/features/feed/useActivityFeed";
import { useFriends } from "@mobile/features/friends/useFriends";
import { useTranslation } from "react-i18next";
import type { ActivityFeedItem } from "@mobile/features/feed/useActivityFeed";
import {
  activityText,
  activityGroupText,
  formatRelativeTime,
} from "@mobile/features/feed/activityText";
import { groupActivityItems } from "@mobile/features/feed/groupActivityItems";
import { useThemeColors } from "@mobile/lib/theme";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { Text } from "@mobile/components/ui";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";

export type ActivityFeedListProps = {
  ListHeaderComponent?: ComponentType | ReactElement;
  ListFooterComponent?: ComponentType | ReactElement;
  onRefresh?: () => Promise<unknown> | void;
  maxItems?: number;
  onShowAll?: () => void;
};

export function ActivityFeedList({
  ListHeaderComponent,
  ListFooterComponent,
  onRefresh,
  maxItems,
  onShowAll,
}: ActivityFeedListProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useActivityFeed();
  const allItems =
    isLoading || (isError && !data)
      ? []
      : (data?.pages.flatMap((page) => page.items) ?? []);
  const entries = groupActivityItems(allItems);
  const isLimited = maxItems !== undefined;
  const rows = isLimited ? entries.slice(0, maxItems) : entries;
  const hasMore = isLimited && (entries.length > maxItems || !!hasNextPage);

  // try/finally（catch 無しの try）は React Compiler が未対応で最適化を
  // 外れるため、Promise.finally で書く
  function handleRefresh() {
    setRefreshing(true);
    const task = onRefresh ? onRefresh() : refetch();
    void Promise.resolve(task).finally(() => setRefreshing(false));
  }

  function onEndReached() {
    if (!isLimited && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }

  return (
    <FlatList
      data={rows}
      keyExtractor={(entry) => entry.key}
      renderItem={({ item: entry }) =>
        entry.kind === "group" ? (
          <ActivityGroupRow items={entry.items} />
        ) : (
          <ActivityRow item={entry.item} />
        )
      }
      ListHeaderComponent={ListHeaderComponent}
      ItemSeparatorComponent={() => (
        <View style={styles.separator} className="bg-border-muted" />
      )}
      // 下端はネイティブのタブバーに潜り込むため、最後の行がその下に
      // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: 32 + insets.bottom },
      ]}
      refreshing={refreshing}
      onRefresh={handleRefresh}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      testID="activity-feed-list"
      ListEmptyComponent=<FeedStatus
        isLoading={isLoading}
        isError={isError && !data}
        onRetry={() => void refetch()}
      />
      ListFooterComponent={
        <>
          {isFetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator color={colors.primaryText} />
            </View>
          ) : null}
          {hasMore && onShowAll ? (
            <TouchableOpacity
              className="items-center py-3"
              onPress={onShowAll}
              accessibilityRole="button"
              accessibilityLabel={t("フレンドの動きをすべて見る")}
              testID="activity-feed-show-all"
            >
              <Text variant="label" tone="primary">
                {t("すべて見る")}
              </Text>
            </TouchableOpacity>
          ) : null}
          {typeof ListFooterComponent === "function" ? (
            <ListFooterComponent />
          ) : (
            ListFooterComponent
          )}
        </>
      }
    />
  );
}

export function FeedStatus({
  isLoading,
  isError,
  onRetry,
}: {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  if (isLoading) {
    return <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />;
  }
  if (isError) {
    return (
      <View className="items-center justify-center px-6 py-10">
        <Text tone="muted" className="mb-4 text-center">
          {t("活動の取得に失敗しました")}
        </Text>
        <TouchableOpacity
          className="rounded-control bg-primary px-6 py-3"
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={t("再読み込み")}
        >
          <Text variant="label" tone="onPrimary">
            {t("再読み込み")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  return <FeedEmptyState />;
}

function FeedEmptyState() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data: friends, isLoading: friendsLoading } = useFriends();

  if (friendsLoading) {
    return <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />;
  }

  if (!friends || friends.length > 0) {
    return (
      <View className="items-center justify-center px-6 py-10">
        <Text tone="muted" className="text-center">
          {t("まだフレンドの活動はありません")}
        </Text>
      </View>
    );
  }

  return (
    <View className="items-center justify-center px-6 py-10">
      <Text tone="muted" className="text-center">
        {t("まだフレンドがいません")}
      </Text>
      <Text variant="subhead" tone="muted" className="mt-1 text-center">
        {t("フレンドを見つけると、ここに活動が表示されます")}
      </Text>
      <View className="mt-5 gap-2.5 self-stretch">
        <TouchableOpacity
          className="items-center rounded-control bg-primary px-5 py-3"
          onPress={() => router.push("/qr-exchange")}
          accessibilityRole="button"
          accessibilityLabel={t("QR で名刺交換")}
          testID="activity-feed-find-friends-qr"
        >
          <Text variant="label" tone="onPrimary">
            {t("QR で名刺交換")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          className="items-center rounded-control border border-border-strong bg-surface px-5 py-3"
          onPress={() =>
            router.push("/(tabs)/hiroba?section=discover&target=users")
          }
          accessibilityRole="button"
          accessibilityLabel={t("ひろばで名刺を探す")}
          testID="activity-feed-find-friends-hiroba"
        >
          <Text variant="label">{t("ひろばで名刺を探す")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function ActivityGroupRow({
  items,
  className,
}: {
  items: ActivityFeedItem[];
  className?: string;
}) {
  const { t } = useTranslation();
  const first = items[0];
  if (!first) return null;
  return (
    <View
      className={`flex-row items-center gap-3 py-3.5 ${className ?? ""}`}
      testID={`activity-group-${first.id}`}
    >
      <ActivityAvatar actor={first.actor} />
      <View className="flex-1 gap-0.5">
        <Text variant="body">{activityGroupText(items, t)}</Text>
        <Text variant="subhead" tone="muted">
          {formatRelativeTime(first.createdAt, t)}
        </Text>
      </View>
      {first.work ? (
        <WorkThumbnail
          uri={first.work.hostedImageUrl}
          title={first.work.title}
          width={36}
          height={50}
          radius={8}
        />
      ) : null}
    </View>
  );
}

function ActivityAvatar({ actor }: { actor: ActivityFeedItem["actor"] }) {
  return actor.profileImageUrl ? (
    <Image
      source={{ uri: actor.profileImageUrl }}
      style={styles.avatar}
      className="bg-surface-strong"
      resizeMode="cover"
    />
  ) : (
    <View
      style={styles.avatar}
      className="items-center justify-center bg-primary-soft"
    >
      <Text variant="subtitle" tone="primary" className="font-bold">
        {actor.username.charAt(0)}
      </Text>
    </View>
  );
}

export function ActivityRow({
  item,
  className,
}: {
  item: ActivityFeedItem;
  className?: string;
}) {
  const { t } = useTranslation();
  const body = (
    <>
      <View className="flex-1 gap-0.5">
        <Text variant="body">{activityText(item, t)}</Text>
        <Text variant="subhead" tone="muted">
          {formatRelativeTime(item.createdAt, t)}
        </Text>
      </View>
      {item.work ? (
        <WorkThumbnail
          uri={item.work.hostedImageUrl}
          title={item.work.title}
          width={36}
          height={50}
          radius={8}
        />
      ) : null}
    </>
  );

  return (
    <View
      className={`flex-row items-center gap-3 py-3.5 ${className ?? ""}`}
      testID={`activity-item-${item.id}`}
    >
      <ActivityAvatar actor={item.actor} />
      {item.work ? (
        <WorkDetailPressable
          work={item.work}
          className="flex-1 flex-row items-center gap-3"
        >
          {body}
        </WorkDetailPressable>
      ) : (
        body
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: 16, paddingBottom: 32, flexGrow: 1 },
  separator: { height: 1 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
});
