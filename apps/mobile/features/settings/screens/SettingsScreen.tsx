import { useRef, useState, type ComponentProps } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { featureFlags } from "@mobile/lib/featureFlags";
import { pushNotifications } from "@mobile/lib/pushNotifications";
import { useDanimeImportEnabled } from "@mobile/lib/featureFlags/useDanimeImportEnabled";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useSignOut } from "@mobile/features/auth/useSignOut";
import { useDanimeEpisodeJob } from "@mobile/features/import/useDanimeImport";
import { episodeJobStatusText } from "@mobile/features/import/episodeJobStatus";
import { BackButton, Button } from "@mobile/components/ui";
import {
  PcPageContainer,
  PcPageHeader,
} from "@mobile/components/layout/PageContainer";
import { GroupedList } from "@mobile/components/ui/grouped-list";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { AnnictConnectionCard } from "@mobile/features/annict/components/AnnictConnectionCard";
import { AppVersionFooter } from "@mobile/features/me/components/AppVersionFooter";
import { DeleteAccountSection } from "@mobile/features/me/components/DeleteAccountSection";
import { MalAttribution } from "@mobile/components/profile/MalAttribution";
import { PasskeySection } from "@mobile/features/me/components/PasskeySection";

export function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const signOut = useSignOut();
  const danimeImportEnabled = useDanimeImportEnabled();
  const { data: episodeJob } = useDanimeEpisodeJob(danimeImportEnabled);
  const passkeyEnabled = featureFlags.passkey;
  const [passkeyMessage, setPasskeyMessage] = useState("");
  const { showSidebar, isDesktop } = useResponsiveLayout();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const sectionYRef = useRef<Record<string, number>>({});
  const [activeNavKey, setActiveNavKey] = useState<string>("connections");

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(tabs)/card");
  };

  const sections = [
    ...(danimeImportEnabled
      ? [
          {
            key: "import",
            title: t("取り込み"),
            rows: [
              {
                key: "danime-import",
                label: t("dアニメストアから取り込む"),
                onPress: () => router.push("/danime-import"),
                accessibilityLabel: t("dアニメストアから取り込む"),
                testID: "settings-danime-import-link",
              },
              ...(episodeJob
                ? [
                    {
                      key: "danime-episode-job",
                      label: t("話数記録: {{status}}", {
                        status: episodeJobStatusText(episodeJob, t),
                      }),
                      onPress: () => router.push("/danime-import"),
                      accessibilityLabel: t("話数記録の進行状況を開く"),
                      testID: "settings-danime-episode-job-link",
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    ...(pushNotifications.isSupported
      ? [
          {
            key: "notifications",
            title: t("通知"),
            rows: [
              {
                key: "notification-settings",
                label: t("通知設定"),
                onPress: () => router.push("/notification-settings"),
                accessibilityLabel: t("通知設定を開く"),
                testID: "settings-notification-link",
              },
            ],
          },
        ]
      : []),
    {
      key: "privacy",
      title: t("プライバシーと安全"),
      rows: [
        {
          key: "blocked-users",
          label: t("ブロック中のユーザー"),
          onPress: () => router.push("/blocked-users"),
          accessibilityLabel: t("ブロック中のユーザーを開く"),
          testID: "settings-blocked-users-link",
        },
      ],
    },
    {
      key: "support",
      title: t("サポート"),
      rows: [
        {
          key: "support",
          label: t("サポート・お問い合わせ"),
          onPress: () => router.push("/support"),
          accessibilityLabel: t("サポート・お問い合わせを開く"),
          testID: "settings-support-link",
        },
        {
          key: "feedback",
          label: t("フィードバック・不具合報告"),
          onPress: () => router.push("/feedback"),
          accessibilityLabel: t("フィードバックを送る"),
          testID: "settings-feedback-link",
        },
      ],
    },
    {
      key: "about",
      title: t("機能一覧・法務"),
      rows: [
        {
          key: "changelog",
          label: t("機能一覧・更新情報"),
          onPress: () => router.push("/changelog"),
          accessibilityLabel: t("機能一覧・更新情報を開く"),
          testID: "settings-changelog-link",
        },
        {
          key: "privacy",
          label: t("プライバシーポリシー"),
          onPress: () => router.push("/privacy"),
          accessibilityLabel: t("プライバシーポリシーを開く"),
          testID: "settings-privacy-link",
        },
        {
          key: "terms",
          label: t("利用規約"),
          onPress: () => router.push("/terms"),
          accessibilityLabel: t("利用規約を開く"),
          testID: "settings-terms-link",
        },
      ],
    },
    ...(__DEV__ || process.env.EXPO_PUBLIC_NEARBY_SPIKE === "true"
      ? [
          {
            key: "dev",
            title: t("開発"),
            rows: [
              ...(__DEV__
                ? [
                    {
                      key: "design-system",
                      label: t("デザインシステム"),
                      onPress: () => router.push("/dev/design-system"),
                      accessibilityLabel: t("デザインシステムを開く"),
                      testID: "settings-design-system-link",
                    },
                  ]
                : []),
              ...(process.env.EXPO_PUBLIC_NEARBY_SPIKE === "true"
                ? [
                    {
                      key: "nearby-exchange",
                      label: t("近づけて交換（試作）"),
                      onPress: () => router.push("/dev/nearby"),
                      accessibilityLabel: t("近づけて交換の試作画面を開く"),
                      testID: "settings-nearby-link",
                    },
                    {
                      key: "nearby-exchange-stage",
                      label: t("近づけて交換の演出（試作）"),
                      onPress: () => router.push("/dev/nearby-stage"),
                      accessibilityLabel: t(
                        "近づけて交換の演出を確かめる画面を開く",
                      ),
                      testID: "settings-nearby-stage-link",
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];

  const scrollToSection = (key: string) => {
    setActiveNavKey(key);
    const y = sectionYRef.current[key];
    if (y !== undefined) {
      scrollRef.current?.scrollTo({ y, animated: true });
    }
  };

  const navItems: {
    key: string;
    label: string;
    icon: ComponentProps<typeof Ionicons>["name"];
  }[] = [
    { key: "connections", label: t("連携と取り込み"), icon: "link-outline" },
    {
      key: "privacy",
      label: t("通知とプライバシー"),
      icon: "notifications-outline",
    },
    { key: "support", label: t("サポート"), icon: "help-circle-outline" },
    {
      key: "about",
      label: t("このアプリについて"),
      icon: "information-circle-outline",
    },
    { key: "account", label: t("アカウント"), icon: "person-outline" },
  ];

  const desktopSectionsContent = (
    <View className="gap-6">
      <View
        onLayout={(e) => {
          sectionYRef.current.connections = e.nativeEvent.layout.y;
        }}
        className="gap-4"
      >
        <View>
          <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
            {t("プロフィール")}
          </Text>
          <Pressable
            onPress={() => router.push("/profile-edit")}
            accessibilityRole="button"
            accessibilityLabel={t("プロフィールを編集")}
            testID="settings-profile-edit-link"
            className="mt-2 flex-row items-center justify-between rounded-card border border-border bg-surface px-4 py-3.5"
          >
            <View className="flex-row items-center gap-3">
              <Ionicons
                name="person-outline"
                size={18}
                color={colors.textSecondary}
              />
              <Text className="text-headline text-foreground">
                {t("プロフィールを編集")}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.iconMuted}
            />
          </Pressable>
        </View>

        <View>
          <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
            {t("連携と取り込み")}
          </Text>
          <View className="mt-2 gap-3">
            <AnnictConnectionCard surface="settings_card" />
            {sections
              .filter((s) => s.key === "import")
              .map((section) => (
                <DesktopSettingsCard key={section.key} rows={section.rows} />
              ))}
          </View>
        </View>
      </View>

      <View
        onLayout={(e) => {
          sectionYRef.current.privacy = e.nativeEvent.layout.y;
        }}
        className="gap-2"
      >
        <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
          {t("通知とプライバシー")}
        </Text>
        <DesktopSettingsCard
          rows={sections
            .filter((s) => s.key === "notifications" || s.key === "privacy")
            .flatMap((s) => s.rows)}
        />
      </View>

      <View
        onLayout={(e) => {
          sectionYRef.current.support = e.nativeEvent.layout.y;
        }}
        className="gap-2"
      >
        <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
          {t("サポート")}
        </Text>
        <DesktopSettingsCard
          rows={sections
            .filter((s) => s.key === "support")
            .flatMap((s) => s.rows)}
        />
      </View>

      <View
        onLayout={(e) => {
          sectionYRef.current.about = e.nativeEvent.layout.y;
        }}
        className="gap-2"
      >
        <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
          {t("このアプリについて")}
        </Text>
        <DesktopSettingsCard
          rows={sections
            .filter((s) => s.key === "about" || s.key === "dev")
            .flatMap((s) => s.rows)}
        />
      </View>

      <View
        onLayout={(e) => {
          sectionYRef.current.account = e.nativeEvent.layout.y;
        }}
        className="gap-4"
      >
        <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
          {t("アカウント")}
        </Text>
        {passkeyEnabled ? (
          <View>
            <PasskeySection
              onSuccess={setPasskeyMessage}
              onError={setPasskeyMessage}
            />
            {passkeyMessage ? (
              <Text
                className="mt-2 text-sm text-secondary"
                accessibilityLiveRegion="polite"
              >
                {passkeyMessage}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Button
          label={t("サインアウト")}
          variant="secondary"
          icon="log-out-outline"
          onPress={() => void signOut()}
          testID="sign-out-button"
        />
        <DeleteAccountSection />
        <MalAttribution />
        {!isDesktop ? <AppVersionFooter /> : null}
      </View>
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["bottom"]}>
      <Stack.Screen
        options={{
          title: t("設定"),
          headerShown: !showSidebar,
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="settings-back-button"
            />
          ),
        }}
      />
      <ScrollView ref={scrollRef} className="flex-1" testID="settings-screen">
        {showSidebar ? (
          <PcPageContainer
            className={isDesktop ? "gap-6 pb-16 pt-8" : "gap-6 pb-16 pt-6"}
          >
            <PcPageHeader title={t("設定")} />
            {isDesktop ? (
              <View className="flex-row items-start gap-8">
                <View
                  className="w-[200px] shrink-0 gap-1"
                  testID="settings-desktop-nav"
                >
                  {navItems.map((item) => {
                    const active = activeNavKey === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => scrollToSection(item.key)}
                        accessibilityRole="button"
                        accessibilityLabel={item.label}
                        accessibilityState={{ selected: active }}
                        {...selectionAccessibilityProps(active)}
                        testID={`settings-nav-${item.key}`}
                        className={`flex-row items-center gap-2.5 rounded-control px-3 py-2 ${
                          active ? "bg-primary-soft" : ""
                        }`}
                      >
                        <Ionicons
                          name={item.icon}
                          size={18}
                          color={active ? colors.primary : colors.textMuted}
                        />
                        <Text
                          className={`text-label ${
                            active
                              ? "font-semibold text-primary-text"
                              : "font-medium text-secondary"
                          }`}
                          numberOfLines={1}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <View className="pt-8">
                    <AppVersionFooter />
                  </View>
                </View>
                <View className="min-w-0 max-w-[680px] flex-1">
                  {desktopSectionsContent}
                </View>
              </View>
            ) : (
              <View className="w-full max-w-[680px]">
                {desktopSectionsContent}
              </View>
            )}
          </PcPageContainer>
        ) : (
          <View className="w-full max-w-2xl self-center pb-16 pt-4">
            <View className="px-6">
              <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
                {t("プロフィール")}
              </Text>
              <Pressable
                onPress={() => router.push("/profile-edit")}
                accessibilityRole="button"
                accessibilityLabel={t("プロフィールを編集")}
                testID="settings-profile-edit-link"
                className="mt-2 flex-row items-center justify-between rounded-card border border-border bg-surface px-4 py-3.5"
              >
                <View className="flex-row items-center gap-3">
                  <Ionicons
                    name="person-outline"
                    size={18}
                    color={colors.textSecondary}
                  />
                  <Text className="text-headline text-foreground">
                    {t("プロフィールを編集")}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.iconMuted}
                />
              </Pressable>
            </View>

            <View className="mt-6 px-6">
              <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
                {t("Annict連携")}
              </Text>
              <View className="mt-2">
                <AnnictConnectionCard surface="settings_card" />
              </View>
            </View>

            <View className="mt-6">
              <GroupedList sections={sections} />
            </View>

            {passkeyEnabled ? (
              <View className="mt-8 px-6">
                <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {t("アカウント")}
                </Text>
                <View className="mt-3">
                  <PasskeySection
                    onSuccess={setPasskeyMessage}
                    onError={setPasskeyMessage}
                  />
                  {passkeyMessage ? (
                    <Text
                      className="mt-2 text-sm text-secondary"
                      accessibilityLiveRegion="polite"
                    >
                      {passkeyMessage}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            <View className="mt-8 px-6">
              <Button
                label={t("サインアウト")}
                variant="secondary"
                icon="log-out-outline"
                onPress={() => void signOut()}
                testID="sign-out-button"
              />
            </View>

            <View className="mt-8 px-6">
              <DeleteAccountSection />
            </View>

            <View className="mt-8 px-6">
              <MalAttribution />
            </View>
            <AppVersionFooter />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function DesktopSettingsCard({
  rows,
}: {
  rows: {
    key: string;
    label: string;
    onPress: () => void;
    accessibilityLabel: string;
    testID?: string;
  }[];
}) {
  const colors = useThemeColors();
  if (rows.length === 0) return null;
  return (
    <View className="overflow-hidden rounded-card border border-border bg-surface">
      {rows.map((row, index) => (
        <Pressable
          key={row.key}
          onPress={row.onPress}
          accessibilityRole="button"
          accessibilityLabel={row.accessibilityLabel}
          testID={row.testID}
          className={`flex-row items-center justify-between px-4 py-3.5${
            index === rows.length - 1 ? "" : " border-b border-border-muted"
          }`}
        >
          <Text className="text-body font-medium text-foreground">
            {row.label}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.iconMuted} />
        </Pressable>
      ))}
    </View>
  );
}
