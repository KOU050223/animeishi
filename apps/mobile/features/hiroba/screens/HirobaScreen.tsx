import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { SegmentedControl } from "@mobile/components/ui";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import { CreateSection } from "@mobile/components/hiroba/CreateSection";
import { DiscoverSection } from "@mobile/components/hiroba/DiscoverSection";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useMarkScreenInteractive } from "@mobile/lib/observe";

const SECTIONS = ["create", "discover"] as const;
type Section = (typeof SECTIONS)[number];

function isSection(value: unknown): value is Section {
  return SECTIONS.includes(value as Section);
}

export type HirobaScreenParams = { section?: string };

export function HirobaScreen({ params }: { params: HirobaScreenParams }) {
  const { t } = useTranslation();
  useMarkScreenInteractive();
  // iOS のネイティブヘッダーは large title 指定で透過になりコンテンツが
  // 下に潜り込むため、固定配置のセグメント切り替えはヘッダー高さ分だけ
  // 下げる（large title が畳まれると値も変わる）。Android/Web はヘッダーが
  // 不透明でコンテンツがバー下から始まるため、同じ余白を取ると
  // ヘッダー下に空白ができてしまう（issue #491）。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  const router = useRouter();
  const { showSidebar, isDesktop } = useResponsiveLayout();
  const section = isSection(params.section) ? params.section : "create";
  const setSection = (next: Section) => router.setParams({ section: next });

  const segmentItems = [
    {
      label: t("つくる"),
      active: section === "create",
      onPress: () => setSection("create"),
      testID: "hiroba-section-create",
    },
    {
      label: t("みつける"),
      active: section === "discover",
      onPress: () => setSection("discover"),
      testID: "hiroba-section-discover",
    },
  ];

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={[]}
      style={{ paddingTop: contentTopPadding }}
      testID="hiroba-screen"
    >
      {showSidebar ? (
        <PcPageContainer className={isDesktop ? "pb-3 pt-8" : "pb-3 pt-6"}>
          <PcPageHeader
            title={t("ひろば")}
            right=<SegmentedControl
              items={segmentItems}
              className="h-9 w-[240px] flex-row rounded-xl bg-surface-muted p-0.5"
            />
          />
        </PcPageContainer>
      ) : (
        <SegmentedControl items={segmentItems} />
      )}
      <View className="flex-1">
        {section === "create" ? <CreateSection /> : <DiscoverSection />}
      </View>
    </SafeAreaView>
  );
}
