import { useRef, useState, type ReactNode } from "react";
import { Stack, useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  Image,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import type { ViewInstance } from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { BackButton } from "@mobile/components/ui";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { alert, confirm } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { publicProfileQueries } from "@mobile/lib/queries/publicProfile";
import type { PublicProfile } from "@mobile/features/user/publicProfile";
import { ExchangeSuccessOverlay } from "@mobile/features/friends/components/ExchangeSuccessOverlay";
import { FriendNoteSection } from "@mobile/features/friends/components/FriendNoteSection";
import { FriendThanksSection } from "@mobile/features/friend-thanks/components/FriendThanksSection";
import { FriendThanksSheet } from "@mobile/features/friend-thanks/components/FriendThanksSheet";
import {
  useSendFriendThanks,
  type ThanksPresetKey,
} from "@mobile/features/friend-thanks/useFriendThanks";
import { FriendUpdatesSection } from "@mobile/features/friends/components/FriendUpdatesSection";
import { ExchangeRecordSection } from "@mobile/features/exchange-records/components/ExchangeRecordSection";
import { PostExchangeRecordSheet } from "@mobile/features/exchange-records/components/PostExchangeRecordSheet";
import { CommonPoints } from "@mobile/features/users/components/CommonPoints";
import { GuestSignUpCta } from "@mobile/features/auth/components/GuestSignUpCta";
import { MeishiSnapshotImage } from "@mobile/features/meishi/components/MeishiSnapshotImage";
import { saveReceivedMeishi } from "@mobile/features/received-meishi";
import { NowWatchingBubble } from "@mobile/features/user/components/NowWatchingBubble";
import { AnimeWorkDetailSheet } from "@mobile/features/works/components";
import type { WorkDetailSheetTarget } from "@mobile/features/works/components";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { trackEvent } from "@mobile/lib/events";
import {
  getReportErrorMessage,
  REPORT_REASONS,
  useBlockUser,
  useReportUser,
} from "@mobile/features/users/useModeration";
import type { ReportReason } from "@mobile/features/users/useModeration";
import {
  useFriends,
  type FriendItem,
} from "@mobile/features/friends/useFriends";
import {
  useAcceptFriendRequest,
  useDeleteFriendRequest,
  useFriendRequests,
  useSendFriendRequest,
} from "@mobile/features/friend-requests/useFriendRequests";
import type { FriendRequestItem } from "@mobile/features/friend-requests/useFriendRequests";
import {
  useQrTokenExchange,
  type QrTokenExchange,
} from "@mobile/features/friends/useQrTokenExchange";
import { QrExchangeConfirmCard } from "@mobile/features/friends/components/QrExchangeConfirmCard";
import { useThemeColors } from "@mobile/lib/theme";
import { SocialLinksList } from "@mobile/features/social-links/components/SocialLinksList";

export type PublicProfileScreenParams = {
  uid?: string;
  handle?: string;
  /** QR の交換トークン。付いていれば開いた時点で交換する */
  qt?: string;
};

export function PublicProfileScreen({
  params,
}: {
  params: PublicProfileScreenParams;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { isSignedIn, userId } = useAuth();
  const colors = useThemeColors();
  const handle = params.handle;

  const { data, isLoading, error } = useQuery({
    ...publicProfileQueries.lookup.query({
      uid: params.uid,
      handle,
      viewerId: userId,
    }),
    enabled: Boolean(handle || params.uid),
  });
  const uid = data?.id ?? params.uid ?? "";

  const relation = useFriendRelation(uid);
  const friendActions = useFriendActions({
    uid,
    username: data?.username,
    relation,
  });
  const moderation = useModerationActions({
    uid,
    username: data?.username,
  });
  const [selectedWork, setSelectedWork] =
    useState<WorkDetailSheetTarget | null>(null);

  const { canModerate, showFriendAction } = viewerActions({
    loaded: !!data,
    isSignedIn: !!isSignedIn,
    viewerId: userId,
    uid,
  });
  // 公開プロフィールの取得を待たない。非公開の相手でもアプリ内スキャナと同じく交換できるようにする
  const qrExchange = useQrTokenExchange({
    uid,
    qrToken: params.qt,
    enabled:
      !!isSignedIn &&
      !!userId &&
      userId !== uid &&
      !relation.isLoading &&
      !relation.hasError &&
      !relation.isFriend,
  });

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  const screenOptions = (
    <Stack.Screen
      options={{
        title: data?.username ?? relation.friend?.username ?? "",
        headerBackVisible: false,
        headerLeft: () => (
          <BackButton
            onPress={handleBack}
            accessibilityLabel={t("戻る")}
            testID="public-profile-back-button"
          />
        ),
      }}
    />
  );

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        {screenOptions}
        <ActivityIndicator
          size="large"
          color={colors.primaryText}
          accessibilityLabel={t("読み込み中")}
        />
      </View>
    );
  }

  if (error || !data) {
    return (
      <PublicProfileUnavailable
        uid={uid}
        notFound={error instanceof ApiRequestError && error.status === 404}
        friend={relation.friend}
        screenOptions={screenOptions}
        qrExchange={qrExchange}
      />
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["bottom"]}>
      {screenOptions}
      <ExchangeLayers uid={uid} friendActions={friendActions} />
      <ScrollView className="flex-1">
        <View className="items-center pt-4 pb-6 px-6">
          {data.meishiSnapshotUrl ? (
            <ReceivedMeishiCard profile={data} />
          ) : null}
          <ProfileHeader profile={data} onPressNowWatching={setSelectedWork} />
          <QrExchangeConfirmCard
            username={data.username}
            exchange={qrExchange}
            canSendRequest={showFriendAction}
          />

          {showFriendAction ? (
            <FriendActionArea
              username={data.username}
              isLoading={relation.isLoading}
              hasError={relation.hasError}
              onRetry={relation.retry}
              isFriend={relation.isFriend}
              receivedRequest={relation.receivedRequest}
              sentRequest={relation.sentRequest}
              isSending={friendActions.isSending}
              isAccepting={friendActions.isAccepting}
              isDeleting={friendActions.isDeleting}
              onSend={friendActions.send}
              onAccept={friendActions.accept}
              onDeleteReceived={friendActions.deleteReceived}
              onCancelSent={friendActions.cancelSent}
            />
          ) : null}

          <ProfileDetails profile={data} />
          <SocialLinksList links={data.socialLinks ?? []} />
          {relation.isFriend ? <FriendOnlySections uid={uid} /> : null}

          {canModerate ? (
            <ModerationSection
              isBlocking={moderation.isBlocking}
              onReport={moderation.openReportSheet}
              onBlock={moderation.pressBlock}
            />
          ) : null}
        </View>

        <ReportSheet
          visible={moderation.reportSheetVisible}
          isSubmitting={moderation.isReporting}
          onClose={moderation.closeReportSheet}
          onSubmit={moderation.submitReport}
        />
      </ScrollView>

      <GuestSignUpCta uid={uid} username={data.username} />

      <ProfileWorkDetailSheet
        work={selectedWork}
        onClose={() => setSelectedWork(null)}
      />
    </SafeAreaView>
  );
}

function viewerActions({
  loaded,
  isSignedIn,
  viewerId,
  uid,
}: {
  loaded: boolean;
  isSignedIn: boolean;
  viewerId: string | null | undefined;
  uid: string;
}) {
  const isOther = loaded && isSignedIn && viewerId !== uid;
  return {
    canModerate: isOther,
    showFriendAction: isOther && !!viewerId,
  };
}

function PublicProfileUnavailable({
  uid,
  notFound,
  friend,
  screenOptions,
  qrExchange,
}: {
  uid: string;
  notFound: boolean;
  friend: FriendItem | undefined;
  screenOptions: ReactNode;
  qrExchange: QrTokenExchange;
}) {
  const { t } = useTranslation();
  if (notFound && friend) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={["bottom"]}>
        {screenOptions}
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ alignItems: "center", padding: 24 }}
        >
          {friend.profileImageUrl ? (
            <Image
              source={{ uri: friend.profileImageUrl }}
              className="w-20 h-20 rounded-full"
            />
          ) : null}
          <Text className="text-xl font-bold text-foreground mt-3">
            {friend.username}
          </Text>
          {friend.bio ? (
            <Text className="text-secondary mt-2">{friend.bio}</Text>
          ) : null}
          <CommonPoints uid={uid} />
          <ExchangeRecordSection uid={uid} />
          <FriendThanksSection uid={uid} />
        </ScrollView>
      </SafeAreaView>
    );
  }
  const message = notFound
    ? t("このプロフィールは存在しないか、非公開です。")
    : t("プロフィールの取得に失敗しました。");
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["bottom"]}>
      {screenOptions}
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-muted text-center">{message}</Text>
        <QrExchangeConfirmCard
          username={undefined}
          exchange={qrExchange}
          canSendRequest={false}
        />
      </View>
    </SafeAreaView>
  );
}

function ExchangeLayers({
  uid,
  friendActions,
}: {
  uid: string;
  friendActions: ReturnType<typeof useFriendActions>;
}) {
  return (
    <>
      {friendActions.exchangeUid ? (
        <ExchangeSuccessOverlay
          uid={friendActions.exchangeUid}
          showProfileLink={false}
          meetingCount={1}
          onClose={friendActions.dismissExchange}
          onRecordPress={friendActions.openRecordSheet}
          onSendThanks={friendActions.openThanksSheet}
        />
      ) : null}
      {friendActions.recordSheetVisible && uid ? (
        <PostExchangeRecordSheet
          uid={uid}
          onClose={friendActions.closeRecordSheet}
        />
      ) : null}
      {friendActions.thanksSheetVisible && uid ? (
        <FriendThanksSheet
          visible
          sending={friendActions.isSendingThanks}
          onClose={friendActions.closeThanksSheet}
          onSubmit={friendActions.sendThanks}
        />
      ) : null}
    </>
  );
}

function FriendOnlySections({ uid }: { uid: string }) {
  return (
    <>
      <CommonPoints uid={uid} />

      <FriendUpdatesSection uid={uid} />

      <FriendNoteSection uid={uid} />

      <ExchangeRecordSection uid={uid} />

      <FriendThanksSection uid={uid} />
    </>
  );
}

function useFriendRelation(uid: string | undefined) {
  const {
    data: friends,
    isLoading: isFriendsLoading,
    isError: isFriendsError,
    refetch: refetchFriends,
  } = useFriends();
  const {
    data: friendRequests,
    isLoading: isRequestsLoading,
    isError: isRequestsError,
    refetch: refetchRequests,
  } = useFriendRequests();

  const friend = friends?.find((f) => f.friendId === uid);
  const isFriend = !!friend;
  const receivedRequest = friendRequests?.received.find(
    (r) => r.userId === uid,
  );
  const sentRequest = friendRequests?.sent.find((r) => r.userId === uid);
  const isLoading = isFriendsLoading || isRequestsLoading;
  const hasError =
    (isFriendsError && !friends) || (isRequestsError && !friendRequests);
  const retry = () => {
    void refetchFriends();
    void refetchRequests();
  };

  return {
    friend,
    isFriend,
    receivedRequest,
    sentRequest,
    isLoading,
    hasError,
    retry,
  };
}

function useFriendActions({
  uid,
  username,
  relation,
}: {
  uid: string | undefined;
  username: string | undefined;
  relation: ReturnType<typeof useFriendRelation>;
}) {
  const { t } = useTranslation();
  const sendFriendRequest = useSendFriendRequest();
  const acceptFriendRequest = useAcceptFriendRequest();
  const deleteFriendRequest = useDeleteFriendRequest();
  const [exchangeUid, setExchangeUid] = useState<string | null>(null);
  const [recordSheetVisible, setRecordSheetVisible] = useState(false);
  const [thanksSheetVisible, setThanksSheetVisible] = useState(false);
  const sendThanksMutation = useSendFriendThanks();

  function sendThanks(presetKey: ThanksPresetKey, body: string | null) {
    if (!uid) return;
    sendThanksMutation.mutate(
      { friendId: uid, presetKey, body },
      {
        onSuccess: () => setThanksSheetVisible(false),
        onError: (e) =>
          alert(
            t("お礼を送れませんでした"),
            e instanceof Error ? e.message : t("お礼の送信に失敗しました"),
            { okLabel: "OK" },
          ),
      },
    );
  }

  function send() {
    if (!uid) return;
    sendFriendRequest.mutate(uid, {
      onSuccess: (result) => {
        if (result.status === "accepted") {
          setExchangeUid(uid);
        }
      },
      onError: (e) => {
        alert(
          t("申請できませんでした"),
          e instanceof ApiRequestError
            ? t(e.message, { defaultValue: e.message })
            : t("フレンド申請に失敗しました"),
          { okLabel: "OK" },
        );
      },
    });
  }

  function accept() {
    if (!uid || !relation.receivedRequest) return;
    acceptFriendRequest.mutate(relation.receivedRequest.id, {
      onSuccess: () => {
        setExchangeUid(uid);
      },
      onError: (e) => {
        alert(
          t("承認できませんでした"),
          e instanceof ApiRequestError
            ? t(e.message, { defaultValue: e.message })
            : t("申請の承認に失敗しました"),
          { okLabel: "OK" },
        );
      },
    });
  }

  function deleteReceived(requestId: number, name: string) {
    confirm(
      t("フレンド申請を削除"),
      t("{{username}}からのフレンド申請を削除しますか？", {
        username: name,
      }),
      () => {
        void deleteFriendRequest
          .mutateAsync(requestId)
          .catch((e) =>
            alert(
              t("申請を削除できませんでした"),
              e instanceof ApiRequestError
                ? t(e.message, { defaultValue: e.message })
                : t("申請の削除に失敗しました"),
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
  }

  function cancelSent() {
    if (!username || !relation.sentRequest) return;
    confirm(
      t("申請を取り消す"),
      t("「{{username}}」へのフレンド申請を取り消しますか？", {
        username,
      }),
      () => {
        void deleteFriendRequest
          .mutateAsync(relation.sentRequest!.id)
          .catch((e) =>
            alert(
              t("申請を取り消せませんでした"),
              e instanceof ApiRequestError
                ? t(e.message, { defaultValue: e.message })
                : t("申請の取消に失敗しました"),
              { okLabel: "OK" },
            ),
          );
      },
      {
        confirmLabel: t("取り消す"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  }

  return {
    exchangeUid,
    dismissExchange: () => setExchangeUid(null),
    recordSheetVisible,
    openRecordSheet: () => {
      setExchangeUid(null);
      setRecordSheetVisible(true);
    },
    closeRecordSheet: () => setRecordSheetVisible(false),
    thanksSheetVisible,
    openThanksSheet: () => {
      setExchangeUid(null);
      setThanksSheetVisible(true);
    },
    closeThanksSheet: () => setThanksSheetVisible(false),
    sendThanks,
    isSendingThanks: sendThanksMutation.isPending,
    send,
    accept,
    deleteReceived,
    cancelSent,
    isSending: sendFriendRequest.isPending,
    isAccepting: acceptFriendRequest.isPending,
    isDeleting: deleteFriendRequest.isPending,
  };
}

function useModerationActions({
  uid,
  username,
}: {
  uid: string | undefined;
  username: string | undefined;
}) {
  const { t } = useTranslation();
  const reportUser = useReportUser();
  const blockUser = useBlockUser();
  const [reportSheetVisible, setReportSheetVisible] = useState(false);

  function runBlock() {
    if (!uid) return;
    blockUser.mutate(uid, {
      onSuccess: () => {
        alert(
          t("ブロックしました"),
          t("ブロック一覧はプロフィール画面から確認できます"),
          {
            okLabel: "OK",
          },
        );
      },
      onError: () => {
        alert(t("ブロックできませんでした"), t("ブロックに失敗しました"), {
          okLabel: "OK",
        });
      },
    });
  }

  function pressBlock() {
    if (!username || !uid) return;
    confirm(
      t("このユーザーをブロック"),
      t(
        "「{{username}}」をブロックしますか？\nフレンド関係は解除され、お互いの名刺が見えなくなります。",
        {
          username,
        },
      ),
      runBlock,
      {
        confirmLabel: t("ブロック"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  }

  function submitReport(reason: ReportReason) {
    if (!uid) return;
    reportUser.mutate(
      { userId: uid, reason },
      {
        onSuccess: () => {
          setReportSheetVisible(false);
          confirm(
            t("通報を受け付けました"),
            t(
              "ご報告ありがとうございます。運営が内容を確認します。\n\nあわせて「{{username}}」をブロックしますか？",
              {
                username: username ?? t("このユーザー"),
              },
            ),
            runBlock,
            {
              confirmLabel: t("ブロックする"),
              cancelLabel: t("しない"),
              destructive: true,
            },
          );
        },
        onError: (error) => {
          setReportSheetVisible(false);
          alert(t("通報できませんでした"), t(getReportErrorMessage(error)), {
            okLabel: "OK",
          });
        },
      },
    );
  }

  return {
    reportSheetVisible,
    openReportSheet: () => setReportSheetVisible(true),
    closeReportSheet: () => setReportSheetVisible(false),
    submitReport,
    pressBlock,
    isBlocking: blockUser.isPending,
    isReporting: reportUser.isPending,
  };
}

function ReceivedMeishiCard({ profile }: { profile: PublicProfile }) {
  const { t } = useTranslation();
  const cardRef = useRef<ViewInstance>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  if (failedUri === profile.meishiSnapshotUrl) {
    return null;
  }

  async function onSave() {
    if (!profile.meishiSnapshotUrl) return;
    setIsSaving(true);
    try {
      await saveReceivedMeishi({
        imageUrl: profile.meishiSnapshotUrl,
        target: cardRef,
        title: t("{{username}}の名刺", { username: profile.username }),
      });
    } catch {
      alert(
        t("画像の保存に失敗しました"),
        t("時間をおいて再度お試しください。"),
        { okLabel: "OK" },
      );
    }
    setIsSaving(false);
  }

  return (
    <View className="mb-4 w-full items-center" testID="received-meishi">
      {/* native の保存はこの View を view-shot で撮るため
          collapsable={false}（Android でフラット化されると撮れない）。 */}
      <View
        ref={cardRef}
        collapsable={false}
        className="w-full"
        style={{ maxWidth: 440 }}
      >
        <MeishiSnapshotImage
          uri={profile.meishiSnapshotUrl}
          fallback={null}
          accessibilityLabel={t("{{username}}の名刺", {
            username: profile.username,
          })}
          testID="received-meishi-snapshot"
          onError={() => setFailedUri(profile.meishiSnapshotUrl)}
        />
      </View>
      <TouchableOpacity
        className="mt-3 bg-primary-soft border border-indigo-200 dark:border-indigo-800 rounded-lg px-4 py-2 items-center"
        onPress={() => void onSave()}
        disabled={isSaving}
        accessibilityRole="button"
        accessibilityLabel={t("名刺を保存")}
        testID="save-meishi-button"
      >
        <Text className="text-xs text-primary-text font-medium">
          {isSaving ? t("保存中...") : t("名刺を保存")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function ProfileHeader({
  profile,
  onPressNowWatching,
}: {
  profile: PublicProfile;
  onPressNowWatching: (work: WorkDetailSheetTarget) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {profile.nowWatching ? (
        <View className="items-center" style={{ marginBottom: -2 }}>
          <NowWatchingBubble
            nowWatching={profile.nowWatching}
            onPress={() =>
              profile.nowWatching && onPressNowWatching(profile.nowWatching)
            }
            testID="now-watching-bubble"
          />
        </View>
      ) : null}
      {profile.profileImageUrl ? (
        <Image
          source={{ uri: profile.profileImageUrl }}
          className="w-24 h-24 rounded-full bg-surface-strong"
          accessibilityLabel={t("{{username}}のアイコン", {
            username: profile.username,
          })}
        />
      ) : (
        <View
          className="w-24 h-24 rounded-full bg-surface-strong items-center justify-center"
          accessibilityLabel={t("{{username}}のアイコン", {
            username: profile.username,
          })}
        >
          <Text className="text-3xl text-secondary">
            {profile.username.charAt(0).toUpperCase()}
          </Text>
        </View>
      )}

      <Text className="text-2xl font-bold text-foreground mt-4">
        {profile.username}
      </Text>
    </>
  );
}

function ProfileDetails({ profile }: { profile: PublicProfile }) {
  const { t } = useTranslation();
  return (
    <>
      {profile.bio ? (
        <Text className="text-secondary text-center mt-2">{profile.bio}</Text>
      ) : null}

      {profile.favoriteQuote ? (
        <View className="mt-4 border-l-4 border-purple-400 pl-3 self-start">
          <Text className="text-muted italic">{profile.favoriteQuote}</Text>
        </View>
      ) : null}

      {profile.genres.length > 0 ? (
        <View className="mt-6 self-start w-full">
          <Text className="text-sm font-semibold text-secondary mb-2">
            {t("好きなジャンル")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {profile.genres.map((g) => (
              <View
                key={g}
                className="bg-purple-100 dark:bg-purple-900 rounded-full px-3 py-1"
              >
                <Text className="text-purple-700 dark:text-purple-300 text-sm">
                  {g}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

function ModerationSection({
  isBlocking,
  onReport,
  onBlock,
}: {
  isBlocking: boolean;
  onReport: () => void;
  onBlock: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="mt-10 w-full border-t border-border-muted pt-4">
      <TouchableOpacity
        className="items-center py-2"
        onPress={onReport}
        accessibilityRole="button"
        accessibilityLabel={t("このユーザーを通報")}
        testID="report-user-button"
      >
        <Text className="text-sm text-muted">{t("このユーザーを通報")}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        className="items-center py-2"
        onPress={onBlock}
        disabled={isBlocking}
        accessibilityRole="button"
        accessibilityLabel={t("このユーザーをブロック")}
        testID="block-user-button"
      >
        <Text className="text-sm text-danger">
          {t("このユーザーをブロック")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function ProfileWorkDetailSheet({
  work,
  onClose,
}: {
  work: WorkDetailSheetTarget | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const favoriteIds = useFavoriteIds();
  const { toggle: toggleFavorite, isPending: isTogglingFavorite } =
    useToggleFavorite(favoriteIds, {
      onError: () =>
        alert(t("推しを更新できませんでした"), t("推しの更新に失敗しました"), {
          okLabel: "OK",
        }),
    });

  return (
    <AnimeWorkDetailSheet
      work={work}
      onClose={onClose}
      isFavorite={work != null && favoriteIds.has(work.annictWorkId)}
      isTogglingFavorite={isTogglingFavorite}
      onToggleFavorite={() => {
        if (work) toggleFavorite(work.annictWorkId);
      }}
      onOpenCharacterTierList={(target) => {
        trackEvent("character_tier_open");
        router.push({
          pathname: "/tier-list",
          params: {
            kind: "character",
            workId: String(target.annictWorkId),
            workTitle: target.title,
          },
        });
      }}
    />
  );
}

function FriendActionArea({
  username,
  isLoading,
  hasError,
  onRetry,
  isFriend,
  receivedRequest,
  sentRequest,
  isSending,
  isAccepting,
  isDeleting,
  onSend,
  onAccept,
  onDeleteReceived,
  onCancelSent,
}: {
  username: string;
  isLoading: boolean;
  hasError: boolean;
  onRetry: () => void;
  isFriend: boolean;
  receivedRequest: FriendRequestItem | undefined;
  sentRequest: FriendRequestItem | undefined;
  isSending: boolean;
  isAccepting: boolean;
  isDeleting: boolean;
  onSend: () => void;
  onAccept: () => void;
  onDeleteReceived: (requestId: number, name: string) => void;
  onCancelSent: () => void;
}) {
  const { t } = useTranslation();

  if (isLoading) return null;

  if (hasError) {
    return (
      <View
        className="mt-4 w-full rounded-lg border border-border px-4 py-2.5 items-center gap-2"
        testID="friends-load-error"
      >
        <Text className="text-sm text-muted">
          {t("フレンド情報を取得できませんでした")}
        </Text>
        <TouchableOpacity
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={t("再試行")}
          testID="friends-retry-button"
        >
          <Text className="text-sm font-semibold text-primary-text">
            {t("再試行")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (isFriend) {
    return (
      <View
        className="mt-4 w-full rounded-lg border border-border px-4 py-2.5 items-center"
        testID="already-friends-badge"
      >
        <Text className="text-sm text-muted">{t("フレンド登録済み")}</Text>
      </View>
    );
  }

  if (receivedRequest) {
    return (
      <View className="mt-4 w-full items-center gap-2">
        <Text
          className="text-sm text-muted"
          testID="friend-request-received-label"
        >
          {t("フレンド申請が届いています")}
        </Text>
        <View className="flex-row gap-2 w-full">
          <TouchableOpacity
            className="flex-1 bg-primary rounded-lg px-4 py-2.5 items-center"
            onPress={onAccept}
            disabled={isAccepting}
            accessibilityRole="button"
            accessibilityLabel={t("申請を承認")}
            testID="accept-friend-request-button"
          >
            <Text className="text-white font-semibold">
              {isAccepting ? t("承認中...") : t("承認")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="flex-1 rounded-lg border border-border px-4 py-2.5 items-center"
            onPress={() => onDeleteReceived(receivedRequest.id, username)}
            disabled={isDeleting}
            accessibilityRole="button"
            accessibilityLabel={t("申請を削除")}
            testID="delete-friend-request-button"
          >
            <Text className="text-secondary font-semibold">{t("削除")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (sentRequest) {
    return (
      <View className="mt-4 w-full items-center gap-2">
        <View
          className="rounded-lg border border-border px-4 py-2.5 items-center self-stretch"
          testID="friend-request-sent-badge"
        >
          <Text className="text-sm text-muted">{t("フレンド申請中")}</Text>
        </View>
        <TouchableOpacity
          className="items-center py-1"
          onPress={onCancelSent}
          disabled={isDeleting}
          accessibilityRole="button"
          accessibilityLabel={t("申請を取り消す")}
          testID="cancel-friend-request-button"
        >
          <Text className="text-xs text-muted">{t("申請を取り消す")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <TouchableOpacity
      className="mt-4 w-full bg-primary rounded-lg px-4 py-2.5 items-center"
      onPress={onSend}
      disabled={isSending}
      accessibilityRole="button"
      accessibilityLabel={t("フレンドを申請")}
      testID="send-friend-request-button"
    >
      <Text className="text-white font-semibold">
        {isSending ? t("申請を送信中...") : t("フレンドを申請")}
      </Text>
    </TouchableOpacity>
  );
}

function ReportSheet({
  visible,
  isSubmitting,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (reason: ReportReason) => void;
}) {
  const { t } = useTranslation();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      scrimAccessibilityLabel={t("通報をやめる")}
    >
      <View className="px-4 pb-8 pt-4">
        <Text className="text-base font-semibold text-foreground">
          {t("このユーザーを通報")}
        </Text>
        <Text className="mt-1 text-xs text-muted">
          {t("理由を選択してください。運営が内容を確認します。")}
        </Text>
        <View className="mt-4 gap-2">
          {REPORT_REASONS.map((reason) => (
            <TouchableOpacity
              key={reason}
              className="rounded-lg border border-slate-200 dark:border-slate-600 px-4 py-3"
              onPress={() => onSubmit(reason)}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityLabel={t("{{reason}}で通報", { reason: t(reason) })}
              testID={`report-reason-${reason}`}
            >
              <Text className="text-foreground">{t(reason)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          className="mt-4 items-center py-2"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("キャンセル")}
        >
          <Text className="text-muted">{t("キャンセル")}</Text>
        </TouchableOpacity>
      </View>
    </BottomSheet>
  );
}
