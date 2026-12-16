import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { SegmentedControl } from "@mobile/components/ui";
import { AnimeSection } from "@mobile/features/works/components/AnimeSection";
import { WatchHistorySection } from "@mobile/features/watch-history/components/WatchHistorySection";
import { FavoritesSection } from "@mobile/features/favorites/components/FavoritesSection";
import { LibraryMoreMenuSheet } from "@mobile/features/library/components/LibraryMoreMenuSheet";
import { useThemeColors } from "@mobile/lib/theme";
import { useMarkScreenInteractive } from "@mobile/lib/observe";

const SECTIONS = ["anime", "history", "favorites"] as const;
type Section = (typeof SECTIONS)[number];

function isSection(value: unknown): value is Section {
  return SECTIONS.includes(value as Section);
}

export type LibraryScreenParams = {
  section?: string;
  q?: string;
  season?: string;
  nav?: string;
};

export function LibraryScreen({ params }: { params: LibraryScreenParams }) {
  useMarkScreenInteractive();
  const { t } = useTranslation();
  // iOS のネイティブヘッダーは large title 指定で透過になりコンテンツが
  // 下に潜り込むため、固定配置のセグメント切り替えはヘッダー高さ分だけ
  // 下げる（large title が畳まれると値も変わる）。Android/Web はヘッダーが
  // 不透明でコンテンツがバー下から始まるため、同じ余白を取ると
  // ヘッダー下に空白ができてしまう（issue #469）。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  const colors = useThemeColors();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const section = isSection(params.section) ? params.section : "anime";
  const setSection = (next: Section) => router.setParams({ section: next });

  const initialQuery =
    typeof params.q === "string" && params.q ? params.q : undefined;

  const initialSeason =
    typeof params.season === "string" && params.season
      ? params.season
      : undefined;
  // 同じ検索条件への遷移でも、遷移のたびに一覧を初期状態から作り直す。
  const listResetKey = [
    initialQuery ?? "",
    initialSeason ?? "",
    typeof params.nav === "string" ? params.nav : "",
  ].join("|");

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: contentTopPadding,
      }}
      edges={[]}
      testID="library-screen"
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => setMenuOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t("ライブラリのメニューを開く")}
              hitSlop={12}
              testID="library-more-menu-button"
              className="h-10 w-10 items-center justify-center rounded-full border border-border bg-surface"
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>
          ),
        }}
      />
      <SegmentedControl
        items={[
          {
            label: t("アニメ"),
            active: section === "anime",
            onPress: () => setSection("anime"),
            testID: "library-section-anime",
          },
          {
            label: t("視聴履歴"),
            active: section === "history",
            onPress: () => setSection("history"),
            testID: "library-section-history",
          },
          {
            label: t("推し"),
            accessibilityLabel: t("推し"),
            active: section === "favorites",
            onPress: () => setSection("favorites"),
            testID: "library-section-favorites",
          },
        ]}
      />
      <View className="flex-1">
        {section === "anime" ? (
          <AnimeSection
            initialQuery={initialQuery}
            initialSeason={initialSeason}
            listResetKey={listResetKey}
          />
        ) : section === "history" ? (
          <WatchHistorySection />
        ) : (
          <FavoritesSection />
        )}
      </View>
      <LibraryMoreMenuSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
      />
    </SafeAreaView>
  );
}
