import { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Button } from "@mobile/components/ui";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import {
  achievementIconName,
  achievementName,
} from "@mobile/features/achievements/definitions";
import type { Achievement } from "@mobile/features/achievements/types";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { useFriendRequests } from "@mobile/features/friend-requests/useFriendRequests";
import { useFriends } from "@mobile/features/friends/useFriends";
import { ProfileMeishiHint } from "@mobile/features/me/components/ProfileMeishiHint";
import { ProfileMeishiPreview } from "@mobile/features/me/components/ProfileMeishiPreview";
import { useProfile } from "@mobile/features/me/useProfile";
import { resolveMeishiDocument } from "@mobile/features/meishi/templates";
import type {
  ImageElement,
  MeishiDocument,
} from "@mobile/features/meishi/types";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import { useMeishiRenderContext } from "@mobile/features/meishi/useMeishiRenderContext";
import { usePublicMeishiSnapshot } from "@mobile/features/meishi/publicSnapshot/usePublicMeishiSnapshot";
import { NowWatchingBubble } from "@mobile/features/user/components/NowWatchingBubble";
import { useMyPage } from "@mobile/features/mypage/useMyPage";
import { BasicInfo } from "@mobile/features/mypage/components/BasicInfo";
import { ProfileInfoSections } from "@mobile/features/mypage/components/ProfileInfoSections";
import { ProfileSection } from "@mobile/features/mypage/components/ProfileSection";
import {
  AnimeWorkDetailSheet,
  type WorkDetailSheetTarget,
} from "@mobile/features/works/components";

export function MeishiTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  // iOS のネイティブヘッダーは large title 指定で透過になりコンテンツが
  // 下に潜り込むため、ヘッダー高さ分だけ下げる。Android/Web はヘッダーが
  // 不透明なので同じ余白は取らない。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={[]}
      style={{ paddingTop: contentTopPadding }}
      testID="meishi-tab-screen"
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => router.push("/settings")}
              accessibilityRole="button"
              accessibilityLabel={t("設定を開く")}
              hitSlop={12}
              testID="meishi-open-settings"
              className="h-10 w-10 items-center justify-center rounded-full border border-border bg-surface"
            >
              <Ionicons
                name="settings-outline"
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>
          ),
        }}
      />
      <MeishiHomeSection />
    </SafeAreaView>
  );
}

function MeishiHomeSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const profile = useProfile();
  const { refetch: refetchProfile } = profile;
  const selfPage = useMyPage(profile.data?.id);
  const { refetch: refetchSelfPage } = selfPage;
  const {
    cards,
    defaultCard,
    pendingSnapshotRepublish,
    clearPendingSnapshotRepublish,
    reload,
  } = useMeishiLibrary();
  const friends = useFriends();
  const { refetch: refetchFriends } = friends;
  const friendRequests = useFriendRequests();
  const { refetch: refetchFriendRequests } = friendRequests;
  const achievements = useAchievements();
  const { refetch: refetchAchievements } = achievements;
  const [previewWidth, setPreviewWidth] = useState(0);
  const [selectedWork, setSelectedWork] =
    useState<WorkDetailSheetTarget | null>(null);
  const { showSidebar, isDesktop, contentWidth } = useResponsiveLayout();

  useFocusEffect(
    useCallback(() => {
      void refetchProfile();
      void refetchSelfPage();
      void reload();
      void refetchAchievements();
      void refetchFriends();
      void refetchFriendRequests();
    }, [
      refetchProfile,
      refetchSelfPage,
      reload,
      refetchAchievements,
      refetchFriends,
      refetchFriendRequests,
    ]),
  );

  if (profile.isLoading) {
    return <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />;
  }

  if (!profile.data) {
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text className="mb-4 text-center text-danger">
          {t("プロフィールの取得に失敗しました")}
        </Text>
        <TouchableOpacity
          className="rounded-control bg-primary px-6 py-3"
          onPress={() => void profile.refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("プロフィールを再取得")}
        >
          <Text className="font-semibold text-on-primary">{t("再試行")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const data = profile.data;
  const meishiDoc = defaultCard?.document ?? null;
  const achievementItems = achievements.data?.achievements ?? [];
  const totalAchievements = achievementItems.length;
  const earnedList = achievementItems.filter((item) => item.earned);
  const earnedAchievements = earnedList.length;
  const recentEarned = earnedList.slice(-3).reverse();
  const latestAchievement = recentEarned[0];
  const nowWatching = data.nowWatching ?? null;
  const cardColumnWidth = contentWidth >= 880 ? 480 : 380;

  const cardBlock = (
    <ProfileSection
      title={t("名刺")}
      access="visible"
      ownVisibility={data.meishiVisibility}
      first
      testID="profile-section-meishi"
    >
      <ProfileMeishiHint />
      <View
        style={
          isDesktop
            ? styles.meishiPreviewFrameDesktop
            : styles.meishiPreviewFrame
        }
        testID="meishi-preview-frame"
        onLayout={(event) => setPreviewWidth(event.nativeEvent.layout.width)}
      >
        <ProfileMeishiPreview
          username={data.username || t("ユーザー")}
          bio={data.bio}
          favoriteQuote={data.favoriteQuote}
          profileImageUrl={data.profileImageUrl}
          profileUrl={buildProfileUrl(data.id)}
          document={meishiDoc}
        />
        {nowWatching && previewWidth > 0 ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.nowWatchingAnchor,
              nowWatchingAnchorFor(meishiDoc, previewWidth),
            ]}
          >
            <NowWatchingBubble
              nowWatching={nowWatching}
              onPress={() => setSelectedWork(nowWatching)}
              testID="now-watching-bubble"
            />
          </View>
        ) : null}
      </View>

      <View className="mt-3 flex-row gap-2.5">
        <View className="flex-1">
          <Button
            label={t("QR を見せる")}
            icon="qr-code-outline"
            onPress={() => router.push("/qr-exchange?mode=generate")}
            testID="meishi-show-qr-button"
          />
        </View>
        <View className="flex-1">
          <Button
            label={t("読み取る")}
            variant="secondary"
            icon="scan-outline"
            onPress={() => router.push("/qr-exchange?mode=scan")}
            testID="meishi-scan-qr-button"
          />
        </View>
      </View>

      <View className="mt-3 flex-row justify-center gap-6">
        <Pressable
          onPress={() => router.push("/meishi/edit")}
          accessibilityRole="button"
          accessibilityLabel={t("名刺を編集")}
          hitSlop={8}
          testID="meishi-edit-button"
        >
          <Text className="text-body font-medium text-primary-text">
            {t("名刺を編集")}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => router.push("/meishi")}
          accessibilityRole="button"
          accessibilityLabel={t("名刺一覧を開く")}
          hitSlop={8}
          testID="meishi-list-button"
        >
          <Text className="text-body font-medium text-primary-text">
            {t("名刺一覧（{{count}} 枚）", { count: cards.length })}
          </Text>
        </Pressable>
      </View>
    </ProfileSection>
  );

  const achievementsCard =
    totalAchievements > 0 ? (
      <Pressable
        className="flex-row items-center gap-3 rounded-control border border-border bg-surface px-4 py-3"
        onPress={() => router.push("/achievements")}
        accessibilityRole="button"
        accessibilityLabel={t("実績一覧を開く")}
        testID="meishi-achievements-summary"
      >
        <RecentAchievementEmblems items={recentEarned} />
        <View className="flex-1">
          <Text className="text-body font-semibold text-foreground">
            {t("実績 {{earned}} / {{total}}", {
              earned: earnedAchievements,
              total: totalAchievements,
            })}
          </Text>
          {latestAchievement ? (
            <Text className="mt-0.5 text-caption text-muted">
              {t("最近：{{title}}", {
                title: achievementName(t, latestAchievement),
              })}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    ) : null;

  const page = selfPage.data;
  const hasBasicInfo =
    !!page &&
    (!!page.bio ||
      !!page.favoriteQuote ||
      page.genres.length > 0 ||
      (page.socialLinks?.length ?? 0) > 0);
  const infoSections = page ? (
    <>
      <ProfileSection
        title={t("基本情報")}
        access="visible"
        ownVisibility={data.basicVisibility}
        first={isDesktop}
        action={
          <Pressable
            onPress={() => router.push("/profile-edit")}
            accessibilityRole="button"
            accessibilityLabel={t("プロフィールを編集")}
            hitSlop={8}
            testID="mypage-edit-basic-button"
          >
            <Text className="text-body font-medium text-primary-text">
              {t("編集")}
            </Text>
          </Pressable>
        }
        testID="profile-section-basic"
      >
        {hasBasicInfo ? (
          <View className="items-center">
            <BasicInfo profile={page} />
          </View>
        ) : (
          <Text className="text-body text-muted">
            {t("自己紹介・好きなジャンル・SNS リンクを追加できます")}
          </Text>
        )}
      </ProfileSection>
      <ProfileInfoSections
        profile={page}
        own={{
          achievements: data.achievementsVisibility,
          watchHistory: data.watchHistoryVisibility,
          oshi: data.oshiVisibility,
        }}
        achievementsBody={achievementsCard ?? undefined}
      />
    </>
  ) : null;

  const friendsSection = (
    <FriendPreviewSection
      friends={friends.data}
      isLoading={friends.isLoading}
      isError={friends.isError}
      onRetry={() => void friends.refetch()}
      requestCount={friendRequests.data?.received.length ?? 0}
      maxItems={isDesktop ? 8 : 3}
    />
  );

  return (
    <>
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="never"
        contentContainerClassName={showSidebar ? "pb-12" : "pb-10 pt-4"}
        testID="meishi-home-scroll"
      >
        {showSidebar ? (
          <PcPageContainer className={isDesktop ? "gap-6 pt-8" : "gap-6 pt-6"}>
            <PcPageHeader title={t("名刺")} />
            {isDesktop ? (
              <View className="flex-row items-start gap-8">
                <View style={{ width: cardColumnWidth }} className="shrink-0">
                  {cardBlock}
                </View>
                <View className="min-w-0 flex-1">
                  {infoSections}
                  {friendsSection}
                </View>
              </View>
            ) : (
              <View className="w-full max-w-lg self-center">
                {cardBlock}
                {infoSections}
                {friendsSection}
              </View>
            )}
          </PcPageContainer>
        ) : (
          <View className="w-full max-w-md self-center px-4">
            {cardBlock}
            {infoSections}
            {friendsSection}
          </View>
        )}
      </ScrollView>
      <ProfileWorkDetailSheet
        work={selectedWork}
        onClose={() => setSelectedWork(null)}
      />
      {pendingSnapshotRepublish && defaultCard ? (
        <InitialSyncSnapshotPublisher
          document={defaultCard.document}
          profile={data}
          onPublished={() => {
            void clearPendingSnapshotRepublish?.();
          }}
        />
      ) : null}
    </>
  );
}

function InitialSyncSnapshotPublisher({
  document,
  profile,
  onPublished,
}: {
  document: MeishiDocument;
  profile: {
    id: string;
    username: string;
    bio: string | null;
    favoriteQuote: string | null;
    profileImageUrl: string | null;
  };
  onPublished: () => void;
}) {
  const context = useMeishiRenderContext({
    username: profile.username,
    bio: profile.bio,
    favoriteQuote: profile.favoriteQuote,
    profileImageUrl: profile.profileImageUrl,
    profileUrl: buildProfileUrl(profile.id),
  });
  const { publish, snapshotElement } = usePublicMeishiSnapshot(
    document,
    context,
  );
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void publish()
      .then(onPublished)
      .catch((error: unknown) => {
        startedRef.current = false;
        console.warn("Public meishi snapshot upload failed", error);
      });
  }, [publish, onPublished]);
  return snapshotElement;
}

function RecentAchievementEmblems({
  items,
}: {
  items: readonly Achievement[];
}) {
  const colors = useThemeColors();
  if (items.length === 0) {
    return (
      <View
        className="items-center justify-center rounded-full border border-border bg-surface-muted"
        style={styles.emblemOuter}
        testID="meishi-achievement-emblem-empty"
      >
        <Ionicons name="medal-outline" size={15} color={colors.textMuted} />
      </View>
    );
  }
  return (
    <View className="flex-row items-center" testID="meishi-achievement-emblems">
      {items.map((item, index) => (
        <View
          key={item.id}
          className="items-center justify-center rounded-full"
          style={[
            styles.emblemOuter,
            index > 0 ? styles.emblemOverlap : undefined,
            {
              backgroundColor: colors.achievementWatchSoft,
              borderColor: colors.achievementWatch,
              borderWidth: 1,
            },
          ]}
        >
          <View
            className="items-center justify-center rounded-full"
            style={[
              styles.emblemInner,
              {
                borderColor: colors.achievementWatch,
                borderWidth: 1,
              },
            ]}
          >
            <Ionicons
              name={achievementIconName(item.kind)}
              size={15}
              color={colors.achievementWatch}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

function FriendPreviewSection({
  friends,
  isLoading,
  isError,
  onRetry,
  requestCount,
  maxItems = 3,
}: {
  friends: ReturnType<typeof useFriends>["data"];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  requestCount: number;
  maxItems?: number;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const visible = friends ? friends.slice(0, maxItems) : null;
  return (
    <View className="mt-7" testID="meishi-friends-preview">
      <View className="flex-row items-end justify-between">
        <View className="flex-row items-center gap-2">
          <Text className="text-title font-bold text-foreground">
            {friends != null
              ? t("フレンド {{count}} 人", { count: friends.length })
              : t("フレンド")}
          </Text>
          {requestCount > 0 ? (
            <Pressable
              onPress={() => router.push("/friends?requests=open")}
              accessibilityRole="button"
              accessibilityLabel={t("フレンド申請 {{count}} 件を確認する", {
                count: requestCount,
              })}
              hitSlop={8}
              className="min-w-5 items-center rounded-full bg-badge px-2 py-0.5"
              testID="meishi-friend-request-pill"
            >
              <Text className="text-caption font-bold text-on-primary">
                {t("申請 {{count}}", { count: requestCount })}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => router.push("/friends")}
          accessibilityRole="button"
          accessibilityLabel={t("フレンド一覧を開く")}
          hitSlop={8}
          testID="meishi-friends-show-all"
        >
          <Text className="text-body font-medium text-primary-text">
            {t("すべて")}
          </Text>
        </Pressable>
      </View>
      <View className="mt-3 overflow-hidden rounded-sheet border border-border bg-surface">
        {visible === null ? (
          isLoading ? (
            <Text className="px-4 py-6 text-center text-sm text-muted">
              {t("読み込み中...")}
            </Text>
          ) : isError ? (
            <View className="items-center px-4 py-6">
              <Text className="mb-3 text-center text-sm text-danger">
                {t("フレンド一覧の取得に失敗しました")}
              </Text>
              <Pressable
                className="rounded-control bg-primary px-4 py-2"
                onPress={onRetry}
                accessibilityRole="button"
                accessibilityLabel={t("フレンド一覧を再取得")}
                testID="meishi-friends-retry-button"
              >
                <Text className="text-sm font-semibold text-on-primary">
                  {t("再試行")}
                </Text>
              </Pressable>
            </View>
          ) : null
        ) : (
          <>
            {visible.map((friend, index) => {
              const date = formatExchangeMonthDay(
                friend.createdAt,
                i18n.language,
              );
              return (
                <Pressable
                  key={friend.friendId}
                  className={`flex-row items-center px-4 py-3${
                    index === visible.length - 1
                      ? ""
                      : " border-b border-border-muted"
                  }`}
                  onPress={() =>
                    router.push({
                      pathname: "/user/[uid]",
                      params: { uid: friend.friendId },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={t("「{{name}}」の名刺を開く", {
                    name: friend.username,
                  })}
                  testID={`meishi-friend-item-${friend.friendId}`}
                >
                  {friend.profileImageUrl ? (
                    <Image
                      source={{ uri: friend.profileImageUrl }}
                      className="h-10 w-10 rounded-full bg-surface-muted"
                    />
                  ) : (
                    <View className="h-10 w-10 items-center justify-center rounded-full bg-primary-soft">
                      <Text className="text-subtitle font-bold text-primary-text">
                        {friend.username.slice(0, 1)}
                      </Text>
                    </View>
                  )}
                  <View className="ml-3 flex-1">
                    <Text className="text-subtitle font-semibold text-foreground">
                      {friend.username}
                    </Text>
                    <Text className="text-subhead text-muted">
                      {isToday(friend.createdAt)
                        ? t("今日 名刺を交換")
                        : t("{{date}}に交換", { date })}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={colors.textMuted}
                  />
                </Pressable>
              );
            })}
            {visible.length === 0 ? (
              <Text className="px-4 py-6 text-center text-sm text-muted">
                {t(
                  "フレンドがいません。QR コードをスキャンして追加してください。",
                )}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const monthDayFormatters = new Map<string, Intl.DateTimeFormat>();

function formatExchangeMonthDay(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  let formatter = monthDayFormatters.get(language);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, {
      month: "long",
      day: "numeric",
    });
    monthDayFormatters.set(language, formatter);
  }
  return formatter.format(date);
}

function isToday(iso: string): boolean {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function nowWatchingAnchorFor(
  meishiDoc: MeishiDocument | null,
  previewWidth: number,
): { left: number; bottom: number } {
  const doc = resolveMeishiDocument(meishiDoc);
  const cardHeight = previewWidth / doc.canvas.aspectRatio;
  const avatar = doc.elements.find(
    (el): el is ImageElement => el.type === "image" && el.source === "avatar",
  );
  if (!avatar) {
    return { left: previewWidth / 2, bottom: cardHeight + 4 };
  }
  return {
    left: (avatar.transform.x + avatar.transform.width / 2) * previewWidth,
    bottom: cardHeight - avatar.transform.y * cardHeight + 4,
  };
}

function ProfileWorkDetailSheet({
  work,
  onClose,
}: {
  work: WorkDetailSheetTarget | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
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

const styles = StyleSheet.create({
  meishiPreviewFrame: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  meishiPreviewFrameDesktop: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  nowWatchingAnchor: {
    position: "absolute",
    transform: [{ translateX: "-50%" }],
    alignItems: "center",
  },
  emblemOuter: {
    width: 34,
    height: 34,
  },
  emblemOverlap: {
    marginLeft: -8,
  },
  emblemInner: {
    width: 24,
    height: 24,
  },
});
