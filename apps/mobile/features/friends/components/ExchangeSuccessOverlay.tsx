import { useEffect } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { useReducedMotion, ZoomIn } from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { haptics } from "@mobile/lib/haptics";
import type { PublicProfile } from "@mobile/features/user/publicProfile";
import { publicProfileQueries } from "@mobile/lib/queries/publicProfile";
import { useThemeColors } from "@mobile/lib/theme";
import { useFriends } from "@mobile/features/friends/useFriends";
import { CommonPoints } from "@mobile/features/users/components/CommonPoints";
import {
  recordExchangeSuccess,
  scheduleStoreReview,
} from "@mobile/features/store-review";

export type ExchangeSuccessOverlayProps = {
  uid: string;
  onClose: () => void;
  showProfileLink?: boolean | undefined;
  onRecordPress?: (() => void) | undefined;
  onShowMyQr?: (() => void) | undefined;
  onSendThanks?: (() => void) | undefined;
  meetingCount?: number | undefined;
};

const cardEntering = ZoomIn.withInitialValues({
  transform: [{ scale: 0.92 }],
}).duration(240);

function ExchangeCard({
  profile,
}: {
  profile: Pick<PublicProfile, "username" | "bio" | "profileImageUrl">;
}) {
  const { t } = useTranslation();
  return (
    <View
      className="w-full rounded-2xl bg-white dark:bg-slate-800 px-6 py-6 items-center"
      testID="exchange-success-card"
    >
      {profile.profileImageUrl ? (
        <Image
          source={{ uri: profile.profileImageUrl }}
          className="w-20 h-20 rounded-full bg-slate-200 dark:bg-slate-700"
          accessibilityLabel={t("{{username}}のアイコン", {
            username: profile.username,
          })}
        />
      ) : (
        <View
          className="w-20 h-20 rounded-full bg-slate-200 dark:bg-slate-700 items-center justify-center"
          accessibilityLabel={t("{{username}}のアイコン", {
            username: profile.username,
          })}
        >
          <Text className="text-2xl text-secondary">
            {profile.username.charAt(0).toUpperCase()}
          </Text>
        </View>
      )}
      <Text className="text-xl font-bold text-foreground mt-3">
        {profile.username}
      </Text>
      {profile.bio ? (
        <Text className="text-sm text-muted mt-1 text-center">
          {profile.bio}
        </Text>
      ) : null}
    </View>
  );
}

export function ExchangeSuccessOverlay({
  uid,
  onClose,
  showProfileLink = true,
  onRecordPress,
  onShowMyQr,
  onSendThanks,
  meetingCount,
}: ExchangeSuccessOverlayProps) {
  const router = useRouter();
  const { userId } = useAuth();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const reduceMotion = useReducedMotion();
  const { data: friends } = useFriends();

  const { data: profile, isLoading } = useQuery(
    publicProfileQueries.detail.query({ uid, viewerId: userId }),
  );
  const cardProfile =
    profile ?? friends?.find((friend) => friend.friendId === uid);

  useEffect(() => {
    haptics.success();
    void recordExchangeSuccess();
  }, []);

  // 記録・お礼へ進むときは頼まず、成功画面を閉じたときだけ頼む
  const close = () => {
    onClose();
    scheduleStoreReview("exchange");
  };

  const openProfile = () => {
    // モーダルを閉じてから遷移しないと、遷移先の上にモーダルが残る
    // （呼び出し側の画面はスタックに残ったままのため）。
    close();
    router.push({ pathname: "/user/[uid]", params: { uid } });
  };

  return (
    <Modal
      visible
      transparent
      animationType={reduceMotion ? "none" : "fade"}
      onRequestClose={close}
      statusBarTranslucent
      testID="exchange-success-modal"
    >
      <View
        className="flex-1 items-center justify-center px-8"
        style={{ backgroundColor: colors.scrim }}
      >
        <Pressable
          className="absolute inset-0"
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={t("閉じる")}
        />
        <Animated.View
          className="w-full items-center"
          {...(reduceMotion ? {} : { entering: cardEntering })}
          testID="exchange-success-overlay"
        >
          <Text className="text-2xl font-bold text-white">
            {t("名刺交換成立")}
          </Text>
          {meetingCount != null && meetingCount > 0 ? (
            <Text
              className="text-sm font-medium text-white/80 mt-1"
              testID="exchange-success-count"
            >
              {t("{{count}}回目の出会い", { count: meetingCount })}
            </Text>
          ) : null}
          <ScrollView
            className="w-full max-w-sm mt-6"
            style={{ maxHeight: 460 }}
            contentContainerStyle={{ paddingBottom: 4 }}
          >
            {cardProfile ? (
              <ExchangeCard profile={cardProfile} />
            ) : isLoading ? (
              <ActivityIndicator
                color="#ffffff"
                accessibilityLabel={t("読み込み中")}
              />
            ) : null}
            <CommonPoints uid={uid} />
          </ScrollView>
          <View className="mt-8 self-stretch items-center gap-3">
            {showProfileLink ? (
              <TouchableOpacity
                className="bg-indigo-600 rounded-lg px-6 py-3 self-stretch items-center"
                onPress={openProfile}
                accessibilityRole="button"
                accessibilityLabel={t("プロフィールを見る")}
                testID="exchange-success-profile-link"
              >
                <Text className="text-white font-semibold">
                  {t("プロフィールを見る")}
                </Text>
              </TouchableOpacity>
            ) : null}
            {onShowMyQr ? (
              <TouchableOpacity
                className="bg-white/15 border border-white/40 rounded-lg px-6 py-3 self-stretch items-center"
                onPress={onShowMyQr}
                accessibilityRole="button"
                accessibilityLabel={t("自分の QR も見せる")}
                testID="exchange-success-show-my-qr"
              >
                <Text className="text-white font-semibold">
                  {t("自分の QR も見せる")}
                </Text>
              </TouchableOpacity>
            ) : null}
            {onRecordPress ? (
              <TouchableOpacity
                className="bg-white/15 border border-white/40 rounded-lg px-6 py-3 self-stretch items-center"
                onPress={onRecordPress}
                accessibilityRole="button"
                accessibilityLabel={t("出会いを記録する")}
                testID="exchange-success-record-button"
              >
                <Text className="text-white font-semibold">
                  {t("出会いを記録する")}
                </Text>
              </TouchableOpacity>
            ) : null}
            {onSendThanks ? (
              <TouchableOpacity
                className="bg-white/15 border border-white/40 rounded-lg px-6 py-3 self-stretch items-center"
                onPress={onSendThanks}
                accessibilityRole="button"
                accessibilityLabel={t("お礼を送る")}
                testID="exchange-success-thanks-button"
              >
                <Text className="text-white font-semibold">
                  {t("お礼を送る")}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              className="px-6 py-3 items-center"
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel={t("閉じる")}
              testID="exchange-success-close"
            >
              <Text className="text-white/80 font-medium">{t("閉じる")}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
