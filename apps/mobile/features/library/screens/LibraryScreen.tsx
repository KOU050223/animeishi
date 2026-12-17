import { useState } from "react";
import { Platform, Pressable, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Input, SegmentedControl } from "@mobile/components/ui";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import { AnimeSection } from "@mobile/features/works/components/AnimeSection";
import { WatchHistorySection } from "@mobile/features/watch-history/components/WatchHistorySection";
import { FavoritesSection } from "@mobile/features/favorites/components/FavoritesSection";
import { LibraryMoreMenuSheet } from "@mobile/features/library/components/LibraryMoreMenuSheet";
import { useResponsiveLayout } from "@mobile/lib/responsive";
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
  const { showSidebar, isDesktop } = useResponsiveLayout();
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

  const [queryOverride, setQueryOverride] = useState<{
    resetKey: string;
    value: string;
  } | null>(null);
  const sharedQuery =
    queryOverride?.resetKey === listResetKey
      ? queryOverride.value
      : (initialQuery ?? "");
  const setSharedQuery = (value: string) =>
    setQueryOverride({ resetKey: listResetKey, value });

  const segmentItems = [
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
  ];

  const moreMenuButton = (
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
  );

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
          headerRight: () => moreMenuButton,
        }}
      />
      {showSidebar ? (
        <PcPageContainer
          className={isDesktop ? "gap-5 pb-3 pt-8" : "gap-4 pb-3 pt-6"}
        >
          <PcPageHeader title={t("ライブラリ")} right={moreMenuButton} />
          <View className="flex-row flex-wrap items-center gap-4">
            <SegmentedControl
              items={segmentItems}
              className={`${isDesktop ? "w-[360px]" : "w-[280px]"} h-9 flex-row rounded-xl bg-surface-muted p-0.5`}
            />
            <View className="h-11 min-w-[220px] flex-1 flex-row items-center gap-2 rounded-control bg-surface-muted px-3">
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <Input
                className="min-w-0 flex-1 border-0 bg-transparent px-0 py-0 text-subtitle text-foreground"
                placeholder={t("タイトル・よみがな・英語名で検索")}
                value={sharedQuery}
                onChangeText={setSharedQuery}
                testID="search-input"
                accessibilityLabel={t("アニメ検索")}
              />
              {sharedQuery ? (
                <TouchableOpacity
                  className="h-7 w-7 items-center justify-center rounded-full bg-surface-strong"
                  onPress={() => setSharedQuery("")}
                  accessibilityRole="button"
                  accessibilityLabel={t("検索語をクリア")}
                >
                  <Ionicons
                    name="close"
                    size={15}
                    color={colors.textSecondary}
                  />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </PcPageContainer>
      ) : (
        <SegmentedControl items={segmentItems} />
      )}
      <View className="flex-1">
        {section === "anime" ? (
          <AnimeSection
            initialQuery={initialQuery}
            initialSeason={initialSeason}
            listResetKey={listResetKey}
            {...(showSidebar ? { externalQuery: sharedQuery } : {})}
          />
        ) : section === "history" ? (
          <WatchHistorySection
            {...(showSidebar ? { externalQuery: sharedQuery } : {})}
          />
        ) : (
          <FavoritesSection
            {...(showSidebar ? { externalQuery: sharedQuery } : {})}
          />
        )}
      </View>
      <LibraryMoreMenuSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
      />
    </SafeAreaView>
  );
}
