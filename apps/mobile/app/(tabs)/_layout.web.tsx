import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Platform, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "@mobile/lib/theme";
import { useReceivedFriendRequestCount } from "@mobile/features/friend-requests/useFriendRequests";
import { useTranslation } from "react-i18next";
import { AnnouncementHost } from "@mobile/features/announcements";
import { useResponsiveLayout } from "@mobile/lib/responsive";

// tabBarIcon の color は型上 ColorValue（null | number | NativeColorValue を
// 含みうる）だが、タブバーが実際に渡すのは tint の文字列のみ。Ionicons は
// string | OpaqueColorValue しか受けないため、型のずれはここ 1 か所に閉じ込める。
const tabIcon =
  (name: ComponentProps<typeof Ionicons>["name"]) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} size={size} color={color as string} />
  );

export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const bottomInset = insets.bottom;
  const friendRequestCount = useReceivedFriendRequestCount();
  const { showSidebar } = useResponsiveLayout();

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          // Web では初回タブ切替まで画面モジュールを待つと、遷移後に前画面の
          // 残像や空白が見えるため、タブ画面を先にマウントする。
          lazy: false,
          tabBarActiveTintColor: colors.primaryText,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: showSidebar
            ? { display: "none" }
            : {
                height: 64 + bottomInset,
                paddingTop: 8,
                paddingBottom: bottomInset + 8,
                backgroundColor: colors.background,
                borderTopColor: colors.border,
              },
          tabBarLabelStyle: {
            fontSize: 11,
            marginTop: 2,
          },
          tabBarItemStyle: {
            paddingVertical: Platform.OS === "web" ? 4 : 0,
          },
        }}
      >
        <Tabs.Screen
          name="(home)"
          options={{
            title: t("ホーム"),
            tabBarIcon: tabIcon("home-outline"),
          }}
        />
        <Tabs.Screen
          name="library"
          options={{
            title: t("ライブラリ"),
            tabBarAccessibilityLabel: t("ライブラリタブ"),
            tabBarIcon: tabIcon("library-outline"),
          }}
        />
        <Tabs.Screen
          name="hiroba"
          options={{
            title: t("ひろば"),
            tabBarAccessibilityLabel: t("ひろばタブ"),
            tabBarIcon: tabIcon("compass-outline"),
          }}
        />
        <Tabs.Screen
          name="meishicho"
          options={{
            title: t("名刺帳"),
            tabBarAccessibilityLabel: t("名刺帳タブ"),
            tabBarButtonTestID: "meishicho-tab-button",
            ...(friendRequestCount > 0
              ? { tabBarBadge: friendRequestCount }
              : {}),
            tabBarIcon: tabIcon("people-outline"),
          }}
        />
        <Tabs.Screen
          name="card"
          options={{
            title: t("マイページ"),
            tabBarAccessibilityLabel: t("マイページタブ"),
            tabBarButtonTestID: "card-tab-button",
            tabBarIcon: tabIcon("person-circle-outline"),
          }}
        />
      </Tabs>
      <AnnouncementHost />
    </>
  );
}
