import { Image, Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Button, Text } from "@mobile/components/ui";
import { alert } from "@mobile/lib/dialog";
import { useThemeColors } from "@mobile/lib/theme";
import { ApiRequestError } from "@mobile/lib/apiError";
import {
  useAcceptFriendRequest,
  useDeleteFriendRequest,
  useFriendRequests,
  type FriendRequestItem,
} from "@mobile/features/friend-requests/useFriendRequests";
import {
  MEISHI_COMPLETION_STEPS,
  MEISHI_COMPLETION_STEP_LABELS,
  type MeishiCompletionStep,
} from "@mobile/features/meishi/completion";
import { useMeishiCompletion } from "@mobile/features/meishi/useMeishiCompletion";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

const MAX_RAIL_REQUESTS = 5;

const STEP_DESTINATIONS: Record<MeishiCompletionStep, Href> = {
  avatar: "/profile-edit",
  displayName: "/profile-edit",
  favorites: "/(tabs)/library?section=anime",
  template: "/meishi/edit",
};

const STEP_ACTION_LABELS: Record<MeishiCompletionStep, TranslationKey> = {
  avatar: "アイコンを設定する",
  displayName: "表示名を設定する",
  favorites: "推し作品を登録する",
  template: "テンプレートを選ぶ",
};

export function HomeDesktopRail() {
  return (
    <View className="w-[300px] shrink-0 gap-4" testID="home-desktop-rail">
      <FriendRequestsRailCard />
      <MeishiStatusRailCard />
    </View>
  );
}

function FriendRequestsRailCard() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data } = useFriendRequests();
  const acceptMutation = useAcceptFriendRequest();
  const deleteMutation = useDeleteFriendRequest();

  const received = data?.received ?? [];
  if (received.length === 0) return null;

  const visible = received.slice(0, MAX_RAIL_REQUESTS);
  const isBusy = acceptMutation.isPending || deleteMutation.isPending;

  const handleAccept = (item: FriendRequestItem) => {
    void acceptMutation.mutateAsync(item.id).catch((e: unknown) => {
      alert(
        t("承認できませんでした"),
        e instanceof ApiRequestError
          ? t(e.message, { defaultValue: e.message })
          : t("申請の承認に失敗しました"),
        { okLabel: t("OK") },
      );
    });
  };

  const handleReject = (item: FriendRequestItem) => {
    void deleteMutation.mutateAsync(item.id).catch((e: unknown) => {
      alert(
        t("削除に失敗しました"),
        e instanceof ApiRequestError
          ? t(e.message, { defaultValue: e.message })
          : t("申請の削除に失敗しました"),
        { okLabel: t("OK") },
      );
    });
  };

  return (
    <View
      className="gap-3 rounded-card border border-border bg-surface p-4"
      testID="home-rail-friend-requests"
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="headline">{t("フレンド申請")}</Text>
        <View className="h-6 min-w-6 items-center justify-center rounded-pill bg-badge px-2">
          <Text variant="caption" tone="onPrimary" className="font-bold">
            {received.length}
          </Text>
        </View>
      </View>

      <View className="gap-3">
        {visible.map((req) => (
          <View
            key={req.id}
            className="flex-row items-center gap-2.5"
            testID={`home-rail-friend-request-${req.id}`}
          >
            <Pressable
              className="min-w-0 flex-1 flex-row items-center gap-2.5"
              onPress={() =>
                router.push({
                  pathname: "/user/[uid]",
                  params: { uid: req.userId },
                })
              }
              accessibilityRole="button"
              accessibilityLabel={t("「{{name}}」の名刺を開く", {
                name: req.username,
              })}
            >
              {req.profileImageUrl ? (
                <Image
                  source={{ uri: req.profileImageUrl }}
                  className="h-9 w-9 shrink-0 rounded-full bg-surface-muted"
                />
              ) : (
                <View className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft">
                  <Text variant="label" tone="primary">
                    {req.username.slice(0, 1)}
                  </Text>
                </View>
              )}
              <View className="min-w-0 flex-1">
                <Text
                  variant="label"
                  className="font-semibold"
                  numberOfLines={1}
                >
                  {req.username}
                </Text>
                {req.bio ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {req.bio}
                  </Text>
                ) : null}
              </View>
            </Pressable>

            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={() => handleAccept(req)}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={t("申請を承認")}
                testID={`home-rail-accept-${req.id}`}
                className="rounded-pill bg-primary px-3 py-1.5"
              >
                <Text
                  variant="caption"
                  tone="onPrimary"
                  className="font-semibold"
                >
                  {t("承認")}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => handleReject(req)}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={t("申請を削除")}
                testID={`home-rail-reject-${req.id}`}
                className="h-7 w-7 items-center justify-center rounded-full border border-border bg-surface"
              >
                <Ionicons name="close" size={14} color={colors.textSecondary} />
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      {received.length > MAX_RAIL_REQUESTS ? (
        <Pressable
          onPress={() => router.push("/friends?requests=open")}
          accessibilityRole="button"
          accessibilityLabel={t("フレンド申請をすべて見る")}
          className="items-center pt-1"
        >
          <Text variant="subhead" tone="primary" className="font-medium">
            {t("すべて")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function MeishiStatusRailCard() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { missing, isComplete, isLoading, isError, reload } =
    useMeishiCompletion();

  useRefetchOnRefocus(() => {
    void reload();
  });

  if (isLoading || isError) return null;

  if (isComplete) {
    return (
      <View
        className="gap-3 rounded-card border border-border bg-surface p-4"
        testID="home-rail-meishi-share"
      >
        <Text variant="headline">{t("名刺を共有")}</Text>
        <Text variant="subhead" tone="muted">
          {t("QR コードやリンクでフレンドと名刺を交換できます")}
        </Text>
        <View className="gap-2">
          <Button
            label={t("QR を見せる")}
            icon="qr-code-outline"
            onPress={() => router.push("/qr-exchange?mode=generate")}
            testID="home-rail-show-qr"
          />
          <Button
            label={t("名刺を見る")}
            variant="secondary"
            icon="id-card-outline"
            onPress={() => router.navigate("/(tabs)/card")}
            testID="home-rail-open-card"
          />
        </View>
      </View>
    );
  }

  const totalSteps = MEISHI_COMPLETION_STEPS.length;
  const doneCount = totalSteps - missing.length;
  const progressPercent =
    `${Math.round((doneCount / totalSteps) * 100)}%` as const;

  return (
    <View
      className="gap-3 rounded-card border border-border bg-surface p-4"
      testID="home-rail-meishi-completion"
    >
      <View className="flex-row items-baseline justify-between gap-2">
        <Text variant="headline">{t("名刺を仕上げる")}</Text>
        <Text variant="subhead" tone="primary" className="font-semibold">
          {t("あと {{count}} 項目", { count: missing.length })}
        </Text>
      </View>

      <View className="h-1.5 overflow-hidden rounded-pill bg-surface-muted">
        <View
          className="h-full rounded-pill bg-primary"
          style={{ width: progressPercent }}
        />
      </View>

      <View className="gap-2">
        {MEISHI_COMPLETION_STEPS.map((step) => {
          const done = !missing.includes(step);
          const label = t(MEISHI_COMPLETION_STEP_LABELS[step]);
          if (done) {
            return (
              <View
                key={step}
                className="flex-row items-center gap-2.5 py-0.5"
                accessible
                accessibilityLabel={t("{{label}} 完了", { label })}
              >
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color={colors.success}
                />
                <Text variant="subhead" tone="secondary">
                  {label}
                </Text>
              </View>
            );
          }
          return (
            <Pressable
              key={step}
              className="flex-row items-center gap-2.5 py-0.5"
              onPress={() => router.push(STEP_DESTINATIONS[step])}
              accessibilityRole="button"
              accessibilityLabel={t(STEP_ACTION_LABELS[step])}
              testID={`home-rail-completion-step-${step}`}
            >
              <Ionicons
                name="ellipse-outline"
                size={18}
                color={colors.iconMuted}
              />
              <Text variant="subhead" tone="default" className="flex-1">
                {label}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={14}
                color={colors.iconMuted}
              />
            </Pressable>
          );
        })}
      </View>

      <Pressable
        onPress={() => router.push("/meishi/edit")}
        accessibilityRole="button"
        accessibilityLabel={t("名刺を編集")}
        testID="home-rail-edit-meishi"
        className="flex-row items-center justify-center gap-2 rounded-control bg-primary-soft px-4 py-2.5"
      >
        <Ionicons name="create-outline" size={16} color={colors.primaryText} />
        <Text variant="label" tone="primary">
          {t("名刺を編集")}
        </Text>
      </Pressable>
    </View>
  );
}
