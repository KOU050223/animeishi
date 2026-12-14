import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BackButton, Button } from "@mobile/components/ui";
import {
  pushNotifications,
  type PushPermission,
} from "@mobile/lib/pushNotifications";
import {
  hasRegisteredDevice,
  registerThisDevice,
} from "../pushTokenRegistration";
import {
  useNotificationSettings,
  useUpdateNotificationSettings,
  type NotificationSettings,
} from "../useNotificationSettings";

function usePushPermission() {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  useEffect(() => {
    const load = () => {
      void pushNotifications.getPermission().then((next) => {
        setPermission(next);
        // OS の設定アプリで許可して戻ってきた端末は、起動し直さなくても届くよう登録する。
        if (next === "granted" && !hasRegisteredDevice()) {
          void registerThisDevice().catch(() => {});
        }
      });
    };
    load();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => subscription.remove();
  }, []);
  return [permission, setPermission] as const;
}

function SettingRow({
  label,
  description,
  value,
  disabled,
  onChange,
  testID,
}: {
  label: string;
  description: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
  testID: string;
}) {
  return (
    <View className="mb-2 flex-row items-center rounded-xl bg-white dark:bg-slate-900 px-4 py-3">
      <View className="mr-3 flex-1">
        <Text className="font-medium text-foreground">{label}</Text>
        <Text className="mt-1 text-xs text-muted">{description}</Text>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        testID={testID}
        accessibilityLabel={label}
      />
    </View>
  );
}

export function NotificationSettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const settings = useNotificationSettings();
  const update = useUpdateNotificationSettings();
  const [permission, setPermission] = usePushPermission();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(tabs)/profile");
  };

  async function allowNotifications() {
    if (permission === "undetermined") {
      const next = await pushNotifications.requestPermission();
      setPermission(next);
      if (next === "granted") await registerThisDevice().catch(() => {});
      return;
    }
    await pushNotifications.openSystemSettings();
  }

  function change(patch: Partial<NotificationSettings>) {
    update.mutate(patch);
  }

  const data = settings.data;
  return (
    <>
      <Stack.Screen
        options={{
          title: t("通知"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="notification-settings-back-button"
            />
          ),
        }}
      />
      <ScrollView contentContainerClassName="px-4 py-6">
        {permission !== null && permission !== "granted" ? (
          <View
            className="mb-6 rounded-xl bg-white dark:bg-slate-900 px-4 py-4"
            testID="notification-permission-banner"
          >
            <Text className="text-sm text-foreground">
              {t("端末の設定で通知が許可されていないため、通知は届きません。")}
            </Text>
            <View className="mt-3">
              <Button
                label={
                  permission === "undetermined"
                    ? t("通知を許可する")
                    : t("設定を開く")
                }
                variant="secondary"
                onPress={() => void allowNotifications()}
                accessibilityLabel={
                  permission === "undetermined"
                    ? t("通知を許可する")
                    : t("設定を開く")
                }
                testID="notification-permission-button"
              />
            </View>
          </View>
        ) : null}

        {!data ? (
          settings.isError ? (
            <Text className="text-sm text-muted">
              {t("通知の設定を読み込めませんでした")}
            </Text>
          ) : (
            <ActivityIndicator />
          )
        ) : (
          <>
            <SettingRow
              label={t("プッシュ通知")}
              description={t("オフにするとすべての通知を止めます")}
              value={data.enabled}
              disabled={false}
              onChange={(enabled) => change({ enabled })}
              testID="notification-setting-enabled"
            />
            <SettingRow
              label={t("フレンドの活動のまとめ")}
              description={t(
                "フレンドの視聴記録・推し・Tier 表の更新を毎日 20 時にまとめて届けます",
              )}
              value={data.friendActivity}
              disabled={!data.enabled}
              onChange={(friendActivity) => change({ friendActivity })}
              testID="notification-setting-friend-activity"
            />
            <SettingRow
              label={t("フレンド申請・承認")}
              description={t(
                "フレンド申請が届いたときと、申請が承認されたときに届けます",
              )}
              value={data.friendRequests}
              disabled={!data.enabled}
              onChange={(friendRequests) => change({ friendRequests })}
              testID="notification-setting-friend-requests"
            />
          </>
        )}
      </ScrollView>
    </>
  );
}
