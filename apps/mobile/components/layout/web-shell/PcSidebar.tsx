import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text } from "@mobile/components/ui";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useThemeColors } from "@mobile/lib/theme";
import { PC_SIDEBAR_WIDTH } from "@mobile/lib/responsive";
import { useReceivedFriendRequestCount } from "@mobile/features/friend-requests/useFriendRequests";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import type { SidebarNavKey } from "../sidebarRoutes";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

interface NavItemConfig {
  key: SidebarNavKey;
  labelKey: TranslationKey;
  icon: IoniconName;
  href: Href;
  testID: string;
}

const PRIMARY_ITEMS: readonly NavItemConfig[] = [
  {
    key: "home",
    labelKey: "ホーム",
    icon: "home-outline",
    href: "/(tabs)/(home)",
    testID: "pc-sidebar-home",
  },
  {
    key: "library",
    labelKey: "ライブラリ",
    icon: "library-outline",
    href: "/(tabs)/library",
    testID: "pc-sidebar-library",
  },
  {
    key: "hiroba",
    labelKey: "ひろば",
    icon: "compass-outline",
    href: "/(tabs)/hiroba",
    testID: "pc-sidebar-hiroba",
  },
  {
    key: "meishicho",
    labelKey: "名刺帳",
    icon: "people-outline",
    href: "/(tabs)/meishicho",
    testID: "pc-sidebar-meishicho",
  },
  {
    key: "card",
    labelKey: "マイページ",
    icon: "person-circle-outline",
    href: "/(tabs)/card",
    testID: "pc-sidebar-card",
  },
];

const FOOTER_ITEMS: readonly NavItemConfig[] = [
  {
    key: "settings",
    labelKey: "設定",
    icon: "settings-outline",
    href: "/settings",
    testID: "pc-sidebar-settings",
  },
  {
    key: "changelog",
    labelKey: "機能一覧・更新情報",
    icon: "sparkles-outline",
    href: "/changelog",
    testID: "pc-sidebar-changelog",
  },
];

export function PcSidebar({ activeKey }: { activeKey: SidebarNavKey | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const friendRequestCount = useReceivedFriendRequestCount();

  return (
    <View
      style={{ width: PC_SIDEBAR_WIDTH }}
      className="h-full shrink-0 border-r border-border bg-surface"
      accessibilityRole="menu"
      testID="pc-sidebar"
    >
      <Pressable
        className="flex-row items-center gap-2.5 px-5 pb-6 pt-7"
        onPress={() => router.navigate("/(tabs)/(home)")}
        accessibilityRole="button"
        accessibilityLabel={t("アニ名刺")}
        testID="pc-sidebar-logo"
      >
        <View className="h-8 w-8 items-center justify-center rounded-lg bg-primary">
          <Ionicons name="id-card-outline" size={18} color={colors.onPrimary} />
        </View>
        <Text variant="headline" className="font-bold">
          {t("アニ名刺")}
        </Text>
      </Pressable>

      <View className="gap-1 px-3">
        {PRIMARY_ITEMS.map((item) => (
          <SidebarNavButton
            key={item.key}
            item={item}
            active={activeKey === item.key}
            badgeCount={item.key === "meishicho" ? friendRequestCount : 0}
            onPress={() => router.navigate(item.href)}
          />
        ))}
      </View>

      <View className="flex-1" />

      <View className="gap-1 border-t border-border px-3 pb-6 pt-3">
        {FOOTER_ITEMS.map((item) => (
          <SidebarNavButton
            key={item.key}
            item={item}
            active={activeKey === item.key}
            badgeCount={0}
            onPress={() => router.navigate(item.href)}
          />
        ))}
      </View>
    </View>
  );
}

function SidebarNavButton({
  item,
  active,
  badgeCount,
  onPress,
}: {
  item: NavItemConfig;
  active: boolean;
  badgeCount: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const label = t(item.labelKey);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      {...selectionAccessibilityProps(active)}
      testID={item.testID}
      className={`flex-row items-center gap-3 rounded-control px-3 py-2.5 ${
        active ? "bg-primary-soft" : ""
      }`}
    >
      <Ionicons
        name={item.icon}
        size={20}
        color={active ? colors.primary : colors.textMuted}
      />
      <Text
        variant="body"
        tone={active ? "primary" : "secondary"}
        className={`flex-1 ${active ? "font-semibold" : "font-medium"}`}
        numberOfLines={1}
      >
        {label}
      </Text>
      {badgeCount > 0 ? (
        <View
          className="min-w-5 items-center rounded-pill bg-badge px-1.5 py-0.5"
          testID={`${item.testID}-badge`}
        >
          <Text variant="micro" tone="onPrimary">
            {badgeCount > 99 ? "99+" : String(badgeCount)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
