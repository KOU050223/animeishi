import { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Image,
  Modal,
  Pressable,
  TouchableOpacity,
  Animated,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { useTranslation } from "react-i18next";
import type { FriendWatchStory } from "@mobile/features/feed/useFriendWatchStories";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import { formatRelativeTime } from "@mobile/features/feed/activityText";
import { useOpenWorkDetail } from "@mobile/features/works/workDetailContext";

const SLIDE_DURATION_MS = 5000;

export function FriendStoryViewer({
  friend,
  onClose,
}: {
  friend: FriendWatchStory;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const openWork = useOpenWorkDetail();
  const items = friend.items;
  const [index, setIndex] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));
  const [isPresented, setIsPresented] = useState(true);
  const pendingWork = useRef<FriendWatchStory["items"][number]["work"]>(null);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const item = items[index];

  // 退場が終わってから詳細シートを開く。iOS でビューアのモーダルの
  // 退場中に次のモーダルを出すと、表示処理が競合して開かれない。
  const openPendingWork = () => {
    const target = pendingWork.current;
    if (!target) return;
    pendingWork.current = null;
    onClose();
    openWork(target);
  };

  // Modal.onDismiss は iOS しか実装されていない。Android は退場完了を
  // 検知できないので、フェードの完了見込み時間後にタイマーで代替する。
  // iOS は onDismiss が先に呼ばれるためタイマー側は打ち消される。
  const dismissToWork = () => {
    progress.stopAnimation();
    setIsPresented(false);
    dismissTimer.current = setTimeout(openPendingWork, 300);
  };

  useEffect(
    () => () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    },
    [],
  );

  const goNext = useCallback(() => {
    if (index + 1 >= items.length) {
      onClose();
      return;
    }
    setIndex(index + 1);
  }, [index, items.length, onClose]);

  const goPrev = () => {
    setIndex((current) => Math.max(0, current - 1));
  };

  useEffect(() => {
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: SLIDE_DURATION_MS,
      // width 割合の補間はレイアウトアニメーションなので JS 駆動
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (finished) goNext();
    });
    return () => animation.stop();
  }, [progress, goNext]);

  if (!item) return null;
  const storyWork = item.work;

  const state = item.meta?.state;
  const statusLabel =
    typeof state === "string" && state in WATCH_STATUS_LABELS
      ? t(WATCH_STATUS_LABELS[state as keyof typeof WATCH_STATUS_LABELS])
      : t("視聴");

  return (
    <Modal
      visible={isPresented}
      animationType="fade"
      onRequestClose={onClose}
      onDismiss={() => {
        if (dismissTimer.current) {
          clearTimeout(dismissTimer.current);
          dismissTimer.current = null;
        }
        openPendingWork();
      }}
      testID="friend-story-viewer"
    >
      <View className="flex-1 bg-black">
        <SafeAreaView className="flex-1" edges={["top", "bottom"]}>
          <View className="z-10 flex-row gap-1 px-3 pt-2">
            {items.map((storyItem, i) => (
              <View
                key={storyItem.id}
                className="h-0.5 flex-1 overflow-hidden rounded bg-white/30"
              >
                {i < index ? (
                  <View className="h-full w-full bg-white" />
                ) : i === index ? (
                  <Animated.View
                    style={[
                      styles.progressFill,
                      {
                        width: progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: ["0%", "100%"],
                        }),
                      },
                    ]}
                  />
                ) : null}
              </View>
            ))}
          </View>

          <View className="z-10 mt-2 flex-row items-center gap-2 px-3">
            {friend.actor.profileImageUrl ? (
              <Image
                source={{ uri: friend.actor.profileImageUrl }}
                style={styles.headerAvatar}
                className="bg-slate-700"
                resizeMode="cover"
              />
            ) : (
              <View
                style={styles.headerAvatar}
                className="items-center justify-center bg-indigo-900"
              >
                <Text className="text-sm font-semibold text-indigo-300">
                  {friend.actor.username.charAt(0)}
                </Text>
              </View>
            )}
            <Text className="flex-1 text-sm font-semibold text-white">
              {friend.actor.username}
              <Text className="font-normal text-white/60">
                {"  "}
                {formatRelativeTime(item.createdAt, t)}
              </Text>
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("閉じる")}
              testID="story-close"
              className="px-2 py-1"
            >
              <Text className="text-2xl leading-6 text-white">×</Text>
            </TouchableOpacity>
          </View>

          <View className="flex-1">
            <View className="flex-1 items-center justify-center gap-4 px-8">
              {item.work?.hostedImageUrl ? (
                <Image
                  source={{ uri: item.work.hostedImageUrl }}
                  style={styles.workImage}
                  className="bg-slate-800"
                  resizeMode="contain"
                  testID="story-work-image"
                />
              ) : (
                <View
                  style={styles.workImage}
                  className="items-center justify-center bg-slate-800"
                />
              )}
              <Text
                className="text-center text-xl font-bold text-white"
                testID="story-work-title"
              >
                {item.work?.title ?? t("作品")}
              </Text>
              <Text className="text-center text-base text-white/80">
                {t("{{status}}にしました", { status: statusLabel })}
              </Text>
            </View>

            <View style={StyleSheet.absoluteFill} className="flex-row">
              <Pressable
                className="h-full"
                style={styles.prevZone}
                onPress={goPrev}
                accessibilityRole="button"
                accessibilityLabel={t("前のストーリー")}
                testID="story-prev"
              />
              {storyWork ? (
                <Pressable
                  className="h-full flex-[3]"
                  onPress={() => {
                    pendingWork.current = storyWork;
                    dismissToWork();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t("{{title}} の詳細を開く", {
                    title: storyWork.title,
                  })}
                  testID="story-work-detail"
                />
              ) : null}
              <Pressable
                className="h-full flex-1"
                onPress={goNext}
                accessibilityRole="button"
                accessibilityLabel={t("次のストーリー")}
                testID="story-next"
              />
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // react-native-css の styled() は style prop のオブジェクトを深く再帰
  // コピーするため、Animated の補間値を含む style とは併用できない。
  // このビューは className ではなく StyleSheet で固定部分を定義する。
  progressFill: {
    height: "100%",
    backgroundColor: "#fff",
  },
  headerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  workImage: {
    height: "55%",
    aspectRatio: 3 / 4,
    maxWidth: "85%",
    borderRadius: 16,
  },
  prevZone: {
    width: "30%",
  },
});
