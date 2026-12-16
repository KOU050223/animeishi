import { useCallback, useState } from "react";
import {
  Platform,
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
import { Button, SegmentedControl } from "@mobile/components/ui";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import { useThemeColors } from "@mobile/lib/theme";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { achievementName } from "@mobile/features/achievements/definitions";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { FriendsSection } from "@mobile/features/friends/components/FriendsSection";
import { QrSection } from "@mobile/features/friends/components/QrSection";
import { useReceivedFriendRequestCount } from "@mobile/features/friend-requests/useFriendRequests";
import { ProfileMeishiHint } from "@mobile/features/me/components/ProfileMeishiHint";
import { ProfileMeishiPreview } from "@mobile/features/me/components/ProfileMeishiPreview";
import { useProfile } from "@mobile/features/me/useProfile";
import { resolveMeishiDocument } from "@mobile/features/meishi/templates";
import type {
  ImageElement,
  MeishiDocument,
} from "@mobile/features/meishi/types";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import { NowWatchingBubble } from "@mobile/features/user/components/NowWatchingBubble";
import {
  AnimeWorkDetailSheet,
  type WorkDetailSheetTarget,
} from "@mobile/features/works/components";

const SECTIONS = ["meishi", "qr", "friends"] as const;
type Section = (typeof SECTIONS)[number];

function isSection(value: unknown): value is Section {
  return SECTIONS.includes(value as Section);
}

export type MeishiTabScreenParams = { section?: string; requests?: string };

export function MeishiTabScreen({ params }: { params: MeishiTabScreenParams }) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  // iOS のネイティブヘッダーは large title 指定で透過になりコンテンツが
  // 下に潜り込むため、固定配置のセグメント切り替えはヘッダー高さ分だけ
  // 下げる。Android/Web はヘッダーが不透明なので同じ余白は取らない。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  const section = isSection(params.section) ? params.section : "meishi";
  const setSection = (next: Section) => router.setParams({ section: next });
  const friendRequestCount = useReceivedFriendRequestCount();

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
            >
              <Ionicons
                name="settings-outline"
                size={22}
                color={colors.primaryText}
              />
            </Pressable>
          ),
        }}
      />
      <SegmentedControl
        items={[
          {
            label: t("名刺"),
            active: section === "meishi",
            onPress: () => setSection("meishi"),
            testID: "meishi-tab-section-meishi",
          },
          {
            label: t("QR交換"),
            active: section === "qr",
            onPress: () => setSection("qr"),
            testID: "meishi-tab-section-qr",
          },
          {
            label: t("フレンド"),
            accessibilityLabel: friendRequestCount
              ? t("{{label}}、{{count}}件の通知", {
                  label: t("フレンド"),
                  count: friendRequestCount,
                })
              : t("フレンド"),
            active: section === "friends",
            onPress: () => setSection("friends"),
            testID: "meishi-tab-section-friends",
            badgeCount: friendRequestCount,
          },
        ]}
      />
      <View className="flex-1">
        {section === "meishi" ? (
          <MeishiHomeSection />
        ) : section === "qr" ? (
          <QrSection />
        ) : (
          <FriendsSection
            key={params.requests === "open" ? "requests-open" : "default"}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function MeishiHomeSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const profile = useProfile();
  const { refetch: refetchProfile } = profile;
  const { defaultCard, reload } = useMeishiLibrary();
  const achievements = useAchievements();
  const { refetch: refetchAchievements } = achievements;
  const [previewWidth, setPreviewWidth] = useState(0);
  const [selectedWork, setSelectedWork] =
    useState<WorkDetailSheetTarget | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refetchProfile();
      void reload();
      void refetchAchievements();
    }, [refetchProfile, reload, refetchAchievements]),
  );

  if (profile.isLoading) {
    return <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />;
  }

  if (profile.isError || !profile.data) {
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
  const earnedAchievements = achievementItems.filter(
    (item) => item.earned,
  ).length;
  const latestAchievement = [...achievementItems]
    .reverse()
    .find((item) => item.earned);
  const nowWatching = data.nowWatching ?? null;

  return (
    <>
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="never"
        contentContainerClassName="pb-10 pt-4"
        testID="meishi-home-scroll"
      >
        <View className="w-full max-w-md self-center px-4">
          <ProfileMeishiHint />
          <View
            style={styles.meishiPreviewFrame}
            testID="meishi-preview-frame"
            onLayout={(event) =>
              setPreviewWidth(event.nativeEvent.layout.width)
            }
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

          {totalAchievements > 0 ? (
            <Pressable
              className="mt-3 flex-row items-center justify-between rounded-control border border-border bg-surface px-4 py-3"
              onPress={() => router.push("/achievements")}
              accessibilityRole="button"
              accessibilityLabel={t("実績一覧を開く")}
              testID="meishi-achievements-summary"
            >
              <Text className="flex-1 text-sm font-medium text-foreground">
                {latestAchievement
                  ? t("実績 {{earned}} / {{total}}・{{title}}", {
                      earned: earnedAchievements,
                      total: totalAchievements,
                      title: achievementName(t, latestAchievement),
                    })
                  : t("実績 {{earned}} / {{total}}", {
                      earned: earnedAchievements,
                      total: totalAchievements,
                    })}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}

          <View className="mt-4 gap-3">
            <Button
              label={t("名刺を編集")}
              icon="create-outline"
              onPress={() => router.push("/meishi/edit")}
              testID="meishi-edit-button"
            />
            <Button
              label={t("名刺一覧")}
              variant="secondary"
              icon="albums-outline"
              onPress={() => router.push("/meishi")}
              testID="meishi-list-button"
            />
            <Button
              label={t("プロフィールを編集")}
              variant="secondary"
              icon="person-outline"
              onPress={() => router.push("/profile-edit")}
              testID="meishi-profile-edit-button"
            />
          </View>
        </View>
      </ScrollView>
      <ProfileWorkDetailSheet
        work={selectedWork}
        onClose={() => setSelectedWork(null)}
      />
    </>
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
  nowWatchingAnchor: {
    position: "absolute",
    transform: [{ translateX: "-50%" }],
    alignItems: "center",
  },
});
