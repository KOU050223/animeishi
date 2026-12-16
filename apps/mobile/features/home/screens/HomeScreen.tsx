import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Platform,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@mobile/components/ui";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import { FriendStoryRail } from "@mobile/features/feed/components/FriendStoryRail";
import { HomeActivityPreview } from "@mobile/features/feed/components/HomeActivityPreview";
import { HomeDesktopRail } from "@mobile/features/home/components/HomeDesktopRail";
import { CurrentSeasonWatchingRail } from "@mobile/features/watch-history/components/CurrentSeasonWatchingRail";
import { MeishiCompletionCard } from "@mobile/features/meishi/components/MeishiCompletionCard";
import { SeasonBestHomeCard } from "@mobile/features/season-best/components/SeasonBestHomeCard";
import { ACTIVITY_FEED_QUERY_KEY } from "@mobile/features/feed/useActivityFeed";
import { FRIEND_WATCH_STORIES_QUERY_KEY } from "@mobile/features/feed/useFriendWatchStories";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/useWatchHistory";
import { SEASON_WATCHING_PROGRESS_QUERY_KEY } from "@mobile/features/watch-history/useSeasonWatchingProgress";
import { ANIME_LIST_QUERY_KEY } from "@mobile/features/works/useAnimeList";
import { featureFlags } from "@mobile/lib/featureFlags";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { alert } from "@mobile/lib/dialog";
import { useMarkScreenInteractive } from "@mobile/lib/observe";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";

export function HomeScreen() {
  useMarkScreenInteractive();
  const { t } = useTranslation();
  // iOS のネイティブヘッダーは large title 指定で透過になり、ScrollView が
  // ヘッダーの下に潜り込む。scroll inset の自動調整はトップの ScrollView に
  // 効かないケースがあるため、library / card と同じくヘッダー高さ分だけ
  // 全体を下げる（large title が畳まれると値も変わる）。Android/Web は
  // ヘッダーが不透明でコンテンツがバー下から始まるため、同じ余白を取ると
  // ヘッダー下に空白ができてしまう（issue #469、#496）。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const { showSidebar, isDesktop } = useResponsiveLayout();

  useRefetchOnRefocus(() => {
    void queryClient.invalidateQueries({ queryKey: ACTIVITY_FEED_QUERY_KEY });
  });

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ACTIVITY_FEED_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: WATCH_HISTORY_QUERY_KEY }),
      queryClient.invalidateQueries({
        queryKey: SEASON_WATCHING_PROGRESS_QUERY_KEY,
      }),
      queryClient.invalidateQueries({
        queryKey: FRIEND_WATCH_STORIES_QUERY_KEY,
      }),
    ]);
  }

  // try/finally（catch 無しの try）は React Compiler が未対応で最適化を
  // 外れるため、Promise.finally で書く
  function handleRefresh() {
    setRefreshing(true);
    void refreshAll().finally(() => setRefreshing(false));
  }

  async function clearCache() {
    await AsyncStorage.removeItem("animeishi-query-cache");
    await queryClient.resetQueries({ queryKey: ANIME_LIST_QUERY_KEY });
    alert(t("キャッシュクリア完了"), t("キャッシュをクリアしました"), {
      okLabel: "OK",
    });
  }

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={[]}
      style={{ paddingTop: contentTopPadding }}
      testID="home-screen"
    >
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
          paddingBottom: 32 + insets.bottom,
        }}
        refreshControl=<RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={colors.primaryText}
        />
        testID="home-scroll"
      >
        {showSidebar ? (
          <PcPageContainer className={isDesktop ? "gap-6 pt-8" : "gap-6 pt-6"}>
            <PcPageHeader title={t("ホーム")} />
            {isDesktop ? (
              <View className="flex-row items-start gap-8">
                <View className="min-w-0 flex-1 gap-8">
                  <FriendStoryRail fullBleed={false} />
                  <SeasonBestHomeCard />
                  <CurrentSeasonWatchingRail fullBleed={false} desktopLayout />
                  <HomeActivityPreview />
                  {featureFlags.debugPanel && (
                    <View className="rounded-card border border-border bg-surface p-4">
                      <Text variant="label" className="mb-2">
                        Debug Panel
                      </Text>
                      <TouchableOpacity
                        className="items-center rounded-control bg-primary px-4 py-2.5"
                        onPress={clearCache}
                        accessibilityRole="button"
                        accessibilityLabel={t("クエリキャッシュをクリア")}
                      >
                        <Text variant="label" tone="onPrimary">
                          {t("QueryCache クリア")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
                <HomeDesktopRail />
              </View>
            ) : (
              <View className="gap-7">
                <FriendStoryRail fullBleed={false} />
                <MeishiCompletionCard />
                <SeasonBestHomeCard />
                <CurrentSeasonWatchingRail fullBleed={false} />
                <HomeActivityPreview />
              </View>
            )}
          </PcPageContainer>
        ) : (
          <View className="w-full max-w-2xl self-center gap-7 px-4 pt-2">
            <FriendStoryRail />
            <MeishiCompletionCard />
            <SeasonBestHomeCard />
            <CurrentSeasonWatchingRail />
            <HomeActivityPreview />

            {featureFlags.debugPanel && (
              <View className="rounded-card border border-border bg-surface p-4">
                <Text variant="label" className="mb-2">
                  Debug Panel
                </Text>
                <TouchableOpacity
                  className="items-center rounded-control bg-primary px-4 py-2.5"
                  onPress={clearCache}
                  accessibilityRole="button"
                  accessibilityLabel={t("クエリキャッシュをクリア")}
                >
                  <Text variant="label" tone="onPrimary">
                    {t("QueryCache クリア")}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <View className="items-center pt-1">
              <TouchableOpacity
                className="min-h-11 items-center justify-center px-4"
                onPress={() => router.push("/changelog")}
                accessibilityRole="button"
                accessibilityLabel={t("機能一覧・更新情報を開く")}
                testID="home-open-changelog"
              >
                <Text variant="subhead" tone="muted">
                  {t("機能一覧・更新情報")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
