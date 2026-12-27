import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  achievementIconName,
  achievementName,
  achievementShareMessage,
  diffNewlyEarned,
  earnedAchievementKeys,
  mergeSeenKeys,
} from "@mobile/features/achievements/definitions";
import {
  loadSeenAchievementKeys,
  saveSeenAchievementKeys,
} from "@mobile/features/achievements/seenStore";
import { shareAchievementMessage } from "@mobile/features/achievements/share";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import type { Achievement } from "@mobile/features/achievements/types";
import { useProfile } from "@mobile/features/me/useProfile";
import { buildShareProfileUrl } from "@mobile/lib/profileUrl";
import { webUrl } from "@mobile/lib/webUrl";

export function AchievementCelebrationHost() {
  const { isSignedIn, userId } = useAuth();
  const { data } = useAchievements();
  const [queue, setQueue] = useState<
    { achievement: Achievement; season: string; userId: string }[]
  >([]);
  const processedSignature = useRef<string | null>(null);

  useEffect(() => {
    if (!isSignedIn || !userId || !data) return;
    const keys = earnedAchievementKeys(data).sort();
    const signature = `${userId}:${keys.join("|")}`;
    if (processedSignature.current === signature) return;
    processedSignature.current = signature;
    let cancelled = false;
    void (async () => {
      const seen = await loadSeenAchievementKeys(userId);
      if (cancelled) return;
      // 読み出せないときは、既存の記録を上書きせずお祝いも出さない。
      if (seen.status === "unreadable") return;
      // 初めての端末では、獲得済みの実績をまとめてお祝いせず既読にする。
      if (seen.status === "none") {
        await saveSeenAchievementKeys(userId, keys);
        return;
      }
      const fresh = diffNewlyEarned(data, seen.keys);
      await saveSeenAchievementKeys(userId, mergeSeenKeys(seen.keys, keys));
      if (cancelled) return;
      if (fresh.length > 0) {
        setQueue(
          fresh.map((achievement) => ({
            achievement,
            season: data.season,
            userId,
          })),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, userId, data]);

  const current = queue[0] ?? null;
  // アカウントを切り替えた後に、前の利用者の実績を出さない。
  if (!current || current.userId !== userId) return null;

  return (
    <AchievementCelebrationOverlay
      achievement={current.achievement}
      season={current.season}
      userId={current.userId}
      onClose={() => setQueue((q) => q.slice(1))}
    />
  );
}

function AchievementCelebrationOverlay({
  achievement,
  season,
  userId,
  onClose,
}: {
  achievement: Achievement;
  season: string;
  userId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const name = achievementName(t, achievement);
  const { data: profile } = useProfile();
  const message = achievementShareMessage(t, {
    achievement,
    season,
    profileUrl:
      profile?.basicVisibility === "public"
        ? buildShareProfileUrl(userId, profile.handle)
        : null,
    appUrl: webUrl,
  });

  const onShare = async () => {
    const result = await shareAchievementMessage(message);
    if (result === "copied") setCopiedFeedback(true);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View
          className="w-full max-w-sm items-center rounded-2xl bg-surface p-6"
          accessibilityViewIsModal
        >
          <View className="h-16 w-16 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900">
            <Ionicons
              name={achievementIconName(achievement.kind)}
              size={34}
              color="#d97706"
            />
          </View>
          <Text className="mt-3 text-lg font-bold text-foreground">
            {t("実績を獲得しました！")}
          </Text>
          <Text className="mt-1 text-base font-semibold text-primary-text">
            {name}
          </Text>
          <Text
            selectable
            className="mt-3 rounded bg-surface-muted p-2 text-xs text-secondary"
          >
            {message}
          </Text>
          <Pressable
            onPress={() => void onShare()}
            className="mt-4 w-full items-center rounded-lg bg-primary px-4 py-2.5"
            accessibilityRole="button"
            accessibilityLabel={t("実績をシェアする")}
          >
            <Text className="text-sm font-semibold text-white">
              {copiedFeedback ? t("コピーしました") : t("シェアする")}
            </Text>
          </Pressable>
          <Pressable
            onPress={onClose}
            className="mt-2 items-center px-4 py-2"
            accessibilityRole="button"
            accessibilityLabel={t("閉じる")}
          >
            <Text className="text-sm text-muted">{t("閉じる")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
