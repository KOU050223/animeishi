import { useCallback, useState, type ReactNode } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import {
  useFriends,
  useRemoveFriend,
} from "@mobile/features/friends/useFriends";
import type { FriendItem } from "@mobile/features/friends/useFriends";
import { useExchangeRecords } from "@mobile/features/exchange-records/useExchangeRecords";
import {
  useFriendThanks,
  useUnreadThanksCount,
} from "@mobile/features/friend-thanks/useFriendThanks";
import { useFriendRequests } from "@mobile/features/friend-requests/useFriendRequests";
import type { FriendRequestItem } from "@mobile/features/friend-requests/useFriendRequests";
import { alert, confirm } from "@mobile/lib/dialog";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import { MeishiSnapshotImage } from "@mobile/features/meishi/components/MeishiSnapshotImage";
import { buildProfileUrl } from "@mobile/lib/profileUrl";

function formatExchangedAt(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(language, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function FriendsSection({
  header,
  openRequestsWhenReceived = false,
}: {
  /** 一覧の上に固定で出すもの（名刺帳タブの QR ボタンなど） */
  header?: ReactNode;
  /** 届いた申請があれば最初から開いておく */
  openRequestsWhenReceived?: boolean;
} = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const { data: friends, isLoading, isError, refetch } = useFriends();
  const { data: exchangeRecords, refetch: refetchRecords } =
    useExchangeRecords();
  const [eventFilter, setEventFilter] = useState<string | null>(null);
  const { data: friendRequests, refetch: refetchRequests } =
    useFriendRequests();
  const unreadThanksCount = useUnreadThanksCount();
  const { refetch: refetchThanks } = useFriendThanks();
  const received = friendRequests?.received ?? [];
  const sent = friendRequests?.sent ?? [];
  const requests = useRequestsExpanded(
    openRequestsWhenReceived && received.length > 0,
  );
  const confirmRemove = useConfirmRemoveFriend();
  const insets = useSafeAreaInsets();

  function openProfile(userId: string) {
    router.push({ pathname: "/user/[uid]", params: { uid: userId } });
  }

  // useFocusEffect はコールバックの参照変化で購読し直すため、useCallback を残す。
  // タブに置くと画面がマウントされたまま戻ってくるので、交換・承認の結果をフォーカスのたびに取り直す
  useFocusEffect(
    useCallback(() => {
      void refetch();
      void refetchRequests();
      void refetchThanks();
    }, [refetch, refetchRequests, refetchThanks]),
  );

  function onRefresh() {
    setRefreshing(true);
    // refetch が失敗してもインジケータは必ず戻す。React Compiler が
    // try/finally 構文を扱えないため Promise の .finally() で戻す（React Doctor 指摘）。
    void Promise.allSettled([
      refetch(),
      refetchRequests(),
      refetchRecords(),
      refetchThanks(),
    ]).finally(() => {
      setRefreshing(false);
    });
  }

  if (isLoading) {
    return (
      <View className="flex-1 bg-background">
        {header}
        <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
      </View>
    );
  }

  if (isError && !friends) {
    return (
      <View className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-danger text-center mb-4">
            {t("フレンド一覧の取得に失敗しました")}
          </Text>
          <TouchableOpacity
            className="bg-primary rounded-lg px-6 py-3"
            onPress={() => refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("フレンド一覧を再取得")}
          >
            <Text className="text-on-primary font-semibold">{t("再試行")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const list = friends ?? [];

  const { eventNames, effectiveFilter, visibleList } = filterFriendsByEvent(
    list,
    exchangeRecords ?? [],
    eventFilter,
  );

  return (
    <View className="flex-1 bg-background">
      {header}
      <FriendsListHeader
        unreadThanksCount={unreadThanksCount}
        friendCount={list.length}
        visibleCount={visibleList.length}
        friendRequestCount={received.length}
        requestsExpanded={requests.expanded}
        onToggleRequests={requests.toggle}
        eventNames={eventNames}
        effectiveFilter={effectiveFilter}
        onChangeFilter={setEventFilter}
      />

      <FlatList
        data={visibleList}
        keyExtractor={(item) => item.friendId}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 32 + insets.bottom },
        ]}
        refreshing={refreshing}
        onRefresh={onRefresh}
        ListHeaderComponent=<FriendRequestsHeader
          received={requests.expanded ? received : []}
          sent={requests.expanded ? sent : []}
          onPressRequest={openProfile}
        />
        renderItem={({ item }) => (
          <FriendCard
            friend={item}
            onPress={() => openProfile(item.friendId)}
            onRemove={() => confirmRemove(item.friendId, item.username)}
          />
        )}
        ListEmptyComponent={
          <View className="items-center justify-center py-16">
            <Text className="text-muted text-center">
              {t(
                "フレンドがいません。QR コードをスキャンして追加してください。",
              )}
            </Text>
          </View>
        }
      />
    </View>
  );
}

/**
 * 申請一覧を開いているか。通知から `?requests=open` で来たら開き、`openedAt` が変わるたびに開き直す。
 * 一度自分で開け閉めしたら、次に通知から来るまではその状態を保つ
 */
function useRequestsExpanded(openByDefault: boolean) {
  const params = useLocalSearchParams<{
    requests?: string;
    openedAt?: string;
  }>();
  const [toggled, setToggled] = useState<{
    param: string | undefined;
    open: boolean;
  } | null>(null);
  const requestsOpenKey =
    params.requests === "open" ? (params.openedAt ?? "initial") : undefined;
  const expanded =
    toggled !== null && toggled.param === requestsOpenKey
      ? toggled.open
      : params.requests === "open" || openByDefault;
  return {
    expanded,
    toggle: () => setToggled({ param: requestsOpenKey, open: !expanded }),
  };
}

function useConfirmRemoveFriend() {
  const { t } = useTranslation();
  const remove = useRemoveFriend();
  return function confirmRemove(friendId: string, name: string) {
    confirm(
      t("フレンドを削除"),
      t("{{username}} をフレンドから削除しますか？", { username: name }),
      () => {
        // 呼び出し別コールバックは連続 mutate で前の呼び出し分が発火しない
        // ため、mutateAsync の promise で失敗を個別に拾う。
        void remove
          .mutateAsync(friendId)
          .catch(() =>
            alert(
              t("フレンドを削除できませんでした"),
              t("フレンドの削除に失敗しました"),
              { okLabel: "OK" },
            ),
          );
      },
      {
        confirmLabel: t("削除"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  };
}

type ExchangeRecord = NonNullable<
  ReturnType<typeof useExchangeRecords>["data"]
>[number];

function filterFriendsByEvent(
  list: FriendItem[],
  exchangeRecords: readonly ExchangeRecord[],
  eventFilter: string | null,
) {
  const eventNames = [
    ...new Set(
      exchangeRecords
        .map((r) => r.eventName)
        .filter((name): name is string => !!name),
    ),
  ];
  const effectiveFilter =
    eventFilter && eventNames.includes(eventFilter) ? eventFilter : null;
  if (!effectiveFilter)
    return { eventNames, effectiveFilter, visibleList: list };
  const filteredIds = new Set(
    exchangeRecords
      .filter((r) => r.eventName === effectiveFilter)
      .map((r) => r.friendId),
  );
  return {
    eventNames,
    effectiveFilter,
    visibleList: list.filter((f) => filteredIds.has(f.friendId)),
  };
}

function FriendsListHeader({
  unreadThanksCount,
  friendCount,
  visibleCount,
  friendRequestCount,
  requestsExpanded,
  onToggleRequests,
  eventNames,
  effectiveFilter,
  onChangeFilter,
}: {
  unreadThanksCount: number;
  friendCount: number;
  visibleCount: number;
  friendRequestCount: number;
  requestsExpanded: boolean;
  onToggleRequests: () => void;
  eventNames: string[];
  effectiveFilter: string | null;
  onChangeFilter: (filter: string | null) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View className="px-4 pt-1 pb-3">
      {unreadThanksCount > 0 ? (
        <TouchableOpacity
          onPress={() => router.push("/thanks")}
          accessibilityRole="button"
          accessibilityLabel={t("新しいお礼が {{count}} 件", {
            count: unreadThanksCount,
          })}
          testID="unread-thanks-banner"
          className="mb-2"
        >
          <Text className="text-sm font-medium text-primary-text">
            {t("新しいお礼が {{count}} 件", { count: unreadThanksCount })}
          </Text>
        </TouchableOpacity>
      ) : null}
      <View className="flex-row items-center justify-between">
        <TouchableOpacity
          onPress={onToggleRequests}
          accessibilityRole="button"
          accessibilityLabel={
            friendRequestCount > 0
              ? t("フレンド申請 {{count}} 件を確認する", {
                  count: friendRequestCount,
                })
              : t("フレンド申請を確認する")
          }
          accessibilityState={{ expanded: requestsExpanded }}
          testID="friend-requests-toggle"
          className="flex-row items-center gap-2"
        >
          <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
            {t("フレンド {{count}} 人", { count: friendCount })}
          </Text>
          {friendRequestCount > 0 ? (
            <View className="min-w-5 items-center rounded-full bg-badge px-1.5 py-0.5">
              <Text className="text-[10px] font-semibold text-on-primary">
                {friendRequestCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
        {effectiveFilter ? (
          <Text className="text-xs text-muted">
            {t("{{count}} 人のフレンド", { count: visibleCount })}
          </Text>
        ) : null}
      </View>
      {eventNames.length > 0 ? (
        <View className="flex-row flex-wrap gap-2 mt-2">
          <EventFilterChip
            label={t("すべて")}
            selected={effectiveFilter === null}
            onPress={() => onChangeFilter(null)}
          />
          {eventNames.map((name) => (
            <EventFilterChip
              key={name}
              label={name}
              selected={effectiveFilter === name}
              onPress={() =>
                onChangeFilter(effectiveFilter === name ? null : name)
              }
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function FriendRequestsHeader({
  received,
  sent,
  onPressRequest,
}: {
  received: FriendRequestItem[];
  sent: FriendRequestItem[];
  onPressRequest: (userId: string) => void;
}) {
  const { t } = useTranslation();
  if (received.length === 0 && sent.length === 0) return null;
  return (
    <View className="mb-4">
      {received.length > 0 ? (
        <FriendRequestGroup
          label={t("届いたフレンド申請")}
          requests={received}
          statusLabel={t("フレンド申請が届いています")}
          makeAccessibilityLabel={(request) =>
            t("{{username}}からのフレンド申請", {
              username: request.username,
            })
          }
          testIDPrefix="friend-request-item"
          onPress={onPressRequest}
        />
      ) : null}
      {sent.length > 0 ? (
        <View {...(received.length > 0 ? { className: "mt-4" } : {})}>
          <FriendRequestGroup
            label={t("送ったフレンド申請")}
            requests={sent}
            statusLabel={t("フレンド申請中")}
            makeAccessibilityLabel={(request) =>
              t("{{username}}へのフレンド申請", {
                username: request.username,
              })
            }
            testIDPrefix="sent-friend-request-item"
            onPress={onPressRequest}
          />
        </View>
      ) : null}
    </View>
  );
}

function EventFilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      {...selectionAccessibilityProps(selected)}
      className={`rounded-full border px-3 py-1.5 ${
        selected ? "border-primary bg-primary" : "border-border"
      }`}
    >
      <Text
        className={`text-xs ${selected ? "text-on-primary" : "text-secondary"}`}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function FriendCard({
  friend,
  onPress,
  onRemove,
}: {
  friend: FriendItem;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t, i18n } = useTranslation();
  const date = formatExchangedAt(friend.createdAt, i18n.language);
  const exchangedLabel =
    friend.source === "qr"
      ? t("{{date}}にQRで交換", { date })
      : friend.source === "request"
        ? t("{{date}}に申請で交換", { date })
        : t("{{date}}に交換", { date });

  const fallbackCard = (
    <MeishiCard
      username={friend.username}
      bio={friend.bio}
      favoriteQuote={friend.favoriteQuote}
      profileImageUrl={friend.profileImageUrl}
      profileUrl={buildProfileUrl(friend.friendId)}
      profileOnly
      hideUnsetFields
    />
  );

  // 名刺を開く領域と削除ボタンは兄弟にする。TouchableOpacity の内側に
  // ボタンを重ねると iOS VoiceOver が親で一括りにして削除ボタンへ
  // 個別にフォーカスできなくなる。
  return (
    <View
      className="rounded-xl border border-border bg-surface p-3"
      testID={`friend-card-${friend.friendId}`}
    >
      <TouchableOpacity
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("「{{name}}」の名刺を開く", {
          name: friend.username,
        })}
        testID={`friend-item-${friend.friendId}`}
      >
        <MeishiSnapshotImage
          uri={friend.meishiSnapshotUrl}
          testID={`friend-snapshot-${friend.friendId}`}
          fallback={fallbackCard}
        />
      </TouchableOpacity>
      <View className="mt-2 flex-row items-center justify-between">
        <Text
          className="text-xs text-muted"
          testID={`friend-exchanged-${friend.friendId}`}
        >
          {exchangedLabel}
        </Text>
        <TouchableOpacity
          onPress={onRemove}
          className="rounded-md px-1.5 py-1"
          accessibilityRole="button"
          accessibilityLabel={t("{{username}}をフレンドから削除", {
            username: friend.username,
          })}
          testID={`friend-remove-${friend.friendId}`}
        >
          <Text className="text-xs text-danger">{t("削除")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function FriendRequestGroup({
  label,
  requests,
  statusLabel,
  makeAccessibilityLabel,
  testIDPrefix,
  onPress,
}: {
  label: string;
  requests: FriendRequestItem[];
  statusLabel: string;
  makeAccessibilityLabel: (request: FriendRequestItem) => string;
  testIDPrefix: string;
  onPress: (userId: string) => void;
}) {
  return (
    <View>
      <Text className="text-xs font-semibold text-muted mb-1">{label}</Text>
      {requests.map((request, index) => (
        <View key={request.id}>
          {index > 0 ? (
            <View style={styles.separator} className="bg-border-muted" />
          ) : null}
          <FriendRequestRow
            request={request}
            statusLabel={statusLabel}
            accessibilityLabel={makeAccessibilityLabel(request)}
            testID={`${testIDPrefix}-${request.userId}`}
            onPress={() => onPress(request.userId)}
          />
        </View>
      ))}
    </View>
  );
}

function FriendRequestRow({
  request,
  statusLabel,
  accessibilityLabel,
  testID,
  onPress,
}: {
  request: FriendRequestItem;
  statusLabel: string;
  accessibilityLabel: string;
  testID: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      className="flex-row items-center py-3 gap-3"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {request.profileImageUrl ? (
        <Image
          source={{ uri: request.profileImageUrl }}
          style={styles.avatar}
          className="bg-surface-strong"
          resizeMode="cover"
        />
      ) : (
        <View
          style={styles.avatarPlaceholder}
          className="bg-primary-soft items-center justify-center"
        >
          <Text className="text-primary-text font-semibold">
            {request.username.charAt(0)}
          </Text>
        </View>
      )}

      <View className="flex-1">
        <Text className="text-foreground font-medium" numberOfLines={1}>
          {request.username}
        </Text>
        <Text className="text-xs text-primary-text mt-0.5">{statusLabel}</Text>
      </View>

      <Text className="text-muted text-lg">›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: 16, paddingBottom: 32, gap: 16 },
  separator: { height: 1 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarPlaceholder: { width: 48, height: 48, borderRadius: 24 },
});
