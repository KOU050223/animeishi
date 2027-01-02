import Ionicons from "@expo/vector-icons/Ionicons";
import { NativeTabs } from "expo-router/native-tabs";
import type { ComponentProps } from "react";
import { useThemeColors } from "@mobile/lib/theme";
import { tabBadgeText } from "@mobile/lib/tabBadge";
import { useReceivedFriendRequestCount } from "@mobile/features/friend-requests/useFriendRequests";
import { useTranslation } from "react-i18next";
import { AnnouncementHost } from "@mobile/features/announcements";
import { usePushNotificationSetup } from "@mobile/features/notifications/usePushNotificationSetup";

const tabIcon = (name: ComponentProps<typeof Ionicons>["name"]) => (
  <NativeTabs.Trigger.Icon
    src=<NativeTabs.Trigger.VectorIcon family={Ionicons} name={name} />
  />
);

export default function TabsLayout() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const friendRequestCount = useReceivedFriendRequestCount();
  const friendRequestBadgeText = tabBadgeText(friendRequestCount);
  usePushNotificationSetup();

  return (
    <>
      <NativeTabs
        tintColor={colors.primaryText}
        iconColor={colors.textMuted}
        labelStyle={{ color: colors.textMuted }}
        // iOS 26+ ではタブバー背景をシステムが描画するため効かないが、Android と
        // iOS 26 未満のために旧 tabBarStyle の backgroundColor / borderTopColor を引き継ぐ。
        backgroundColor={colors.background}
        shadowColor={colors.border}
      >
        <NativeTabs.Trigger name="(home)">
          <NativeTabs.Trigger.Label>{t("ホーム")}</NativeTabs.Trigger.Label>
          {tabIcon("home-outline")}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="library"
          accessibilityLabel={t("ライブラリタブ")}
        >
          <NativeTabs.Trigger.Label>{t("ライブラリ")}</NativeTabs.Trigger.Label>
          {tabIcon("library-outline")}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="hiroba" accessibilityLabel={t("ひろばタブ")}>
          <NativeTabs.Trigger.Label>{t("ひろば")}</NativeTabs.Trigger.Label>
          {tabIcon("compass-outline")}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="meishicho"
          accessibilityLabel={t("名刺帳タブ")}
          testID="meishicho-tab-button"
        >
          <NativeTabs.Trigger.Label>{t("名刺帳")}</NativeTabs.Trigger.Label>
          {tabIcon("people-outline")}
          <NativeTabs.Trigger.Badge
            hidden={friendRequestCount === 0}
            {...(friendRequestBadgeText !== undefined
              ? { children: friendRequestBadgeText }
              : {})}
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="card"
          accessibilityLabel={t("マイページタブ")}
          testID="card-tab-button"
        >
          <NativeTabs.Trigger.Label>{t("マイページ")}</NativeTabs.Trigger.Label>
          {tabIcon("person-circle-outline")}
        </NativeTabs.Trigger>
      </NativeTabs>
      <AnnouncementHost />
    </>
  );
}
