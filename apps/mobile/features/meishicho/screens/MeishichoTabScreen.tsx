import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Button } from "@mobile/components/ui";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { FriendsSection } from "@mobile/features/friends/components/FriendsSection";

/** 名刺帳: 交換（QR を見せる・読む）と、その結果のつながり（申請・フレンド・出会いの記録） */
export function MeishichoTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { showSidebar } = useResponsiveLayout();
  // iOS のネイティブヘッダーは large title で透過になり、内容が下に潜り込むため下げる
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;

  const qrActions = (
    <PcPageContainer
      className={showSidebar ? "gap-4 pt-6 pb-2" : "px-4 pt-4 pb-2"}
    >
      {showSidebar ? <PcPageHeader title={t("名刺帳")} /> : null}
      <View className="w-full max-w-lg flex-row gap-2.5 self-center">
        <View className="flex-1">
          <Button
            label={t("QR を見せる")}
            icon="qr-code-outline"
            onPress={() => router.push("/qr-exchange?mode=generate")}
            testID="meishicho-show-qr-button"
          />
        </View>
        <View className="flex-1">
          <Button
            label={t("読み取る")}
            variant="secondary"
            icon="scan-outline"
            onPress={() => router.push("/qr-exchange?mode=scan")}
            testID="meishicho-scan-qr-button"
          />
        </View>
      </View>
    </PcPageContainer>
  );

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={[]}
      style={{ paddingTop: contentTopPadding }}
      testID="meishicho-tab-screen"
    >
      <FriendsSection header={qrActions} openRequestsWhenReceived />
    </SafeAreaView>
  );
}
