import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Stack, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import {
  Platform,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Icon } from "@mobile/components/ui";
import type { IconName } from "@mobile/components/ui";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { FriendStoryRail } from "@mobile/features/feed/components/FriendStoryRail";
import { CurrentSeasonWatchingRail } from "@mobile/features/watch-history/components/CurrentSeasonWatchingRail";
import { MeishiCompletionCard } from "@mobile/features/meishi/components/MeishiCompletionCard";
import { SeasonBestHomeCard } from "@mobile/features/season-best/components/SeasonBestHomeCard";
import { ActivityFeedSection } from "@mobile/features/feed/components/ActivityFeedSection";
import { ACTIVITY_FEED_QUERY_KEY } from "@mobile/features/feed/useActivityFeed";
import { FRIEND_WATCH_STORIES_QUERY_KEY } from "@mobile/features/feed/useFriendWatchStories";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/useWatchHistory";
import { ANIME_LIST_QUERY_KEY } from "@mobile/features/works/useAnimeList";
import { featureFlags } from "@mobile/lib/featureFlags";
import { useThemeColors } from "@mobile/lib/theme";
import { alert } from "@mobile/lib/dialog";
import { useMarkScreenInteractive } from "@mobile/lib/observe";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";

const HOME_FEED_MAX_ITEMS = 5;

export function HomeScreen() {
  useMarkScreenInteractive();
  const { t } = useTranslation();
  // iOS のネイティブヘッダーは large title 指定で透過になり、FlatList が
  // ヘッダーの下に潜り込む。scroll inset の自動調整はトップの ScrollView に
  // 効かないケースがあるため、library / profile と同じくヘッダー高さ分だけ
  // 全体を下げる（large title が畳まれると値も変わる）。Android/Web は
  // ヘッダーが不透明でコンテンツがバー下から始まるため、同じ余白を取ると
  // ヘッダー下に空白ができてしまう（issue #469、#496）。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  const queryClient = useQueryClient();
  const router = useRouter();

  useRefetchOnRefocus(() => {
    void queryClient.invalidateQueries({ queryKey: ACTIVITY_FEED_QUERY_KEY });
  });

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ACTIVITY_FEED_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: WATCH_HISTORY_QUERY_KEY }),
      queryClient.invalidateQueries({
        queryKey: FRIEND_WATCH_STORIES_QUERY_KEY,
      }),
    ]);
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
      className="flex-1 bg-slate-50 dark:bg-slate-950"
      edges={[]}
      style={{ paddingTop: contentTopPadding }}
      testID="home-screen"
    >
      <Stack.Screen options={{ headerRight: () => <HomeHeaderButtons /> }} />
      <ActivityFeedSection
        onRefresh={refreshAll}
        ListHeaderComponent={
          <View>
            <FriendStoryRail />
            <SeasonBestHomeCard />
            <CurrentSeasonWatchingRail />
            <MeishiCompletionCard />

            {featureFlags.debugPanel && (
              <View className="mt-8 p-4 border border-yellow-400 dark:border-yellow-600 rounded-xl bg-yellow-50 dark:bg-yellow-950">
                <Text className="text-yellow-700 dark:text-yellow-300 font-bold mb-2">
                  Debug Panel
                </Text>
                <TouchableOpacity
                  className="bg-yellow-400 rounded-lg px-4 py-2"
                  onPress={clearCache}
                  accessibilityRole="button"
                  accessibilityLabel={t("クエリキャッシュをクリア")}
                >
                  <Text className="text-yellow-900 font-semibold">
                    {t("QueryCache クリア")}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <Text className="mb-1 mt-6 text-base font-semibold text-foreground">
              {t("フレンドの動き")}
            </Text>
          </View>
        }
        maxItems={HOME_FEED_MAX_ITEMS}
        onShowAll={() => router.push("/(tabs)/social?section=activity")}
        ListFooterComponent={
          <View className="items-center pt-8">
            <TouchableOpacity
              className="min-h-11 items-center justify-center px-4"
              onPress={() => router.push("/changelog")}
              accessibilityRole="button"
              accessibilityLabel={t("機能一覧・更新情報を開く")}
              testID="home-open-changelog"
            >
              <Text className="text-xs text-muted">
                {t("機能一覧・更新情報")}
              </Text>
            </TouchableOpacity>
          </View>
        }
      />
    </SafeAreaView>
  );
}

function HomeHeaderButtons() {
  const router = useRouter();
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center">
      <HeaderIconButton
        testID="home-open-meishi-edit"
        icon="id-card-outline"
        label={t("名刺を作る")}
        onPress={() => router.push("/meishi/edit")}
      />
      <HeaderIconButton
        testID="home-open-qr"
        icon="qr-code-outline"
        label={t("QR 交換")}
        onPress={() => router.push("/(tabs)/social?section=qr")}
      />
      <HeaderIconButton
        testID="home-open-feedback"
        icon="chatbubble-ellipses-outline"
        label={t("不具合報告")}
        onPress={() => router.push("/feedback")}
      />
    </View>
  );
}

// accessibilityLabel は表示ラベルと揃える（音声操作は見えている文言でボタンを
// 指定するため、別名を置くと呼び出せなくなる）。
function HeaderIconButton({
  testID,
  icon,
  label,
  onPress,
}: {
  testID: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      className="h-11 min-w-11 items-center justify-center px-1"
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Icon name={icon} size={22} color={colors.primaryText} />
      <Text
        className="mt-0.5 text-[10px] leading-3"
        style={{ color: colors.primaryText }}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
    </Pressable>
  );
}
