import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useFriendUpdates } from "@mobile/features/friends/useFriendUpdates";
import type { FriendUpdateItem } from "@mobile/features/friends/useFriendUpdates";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import { formatRelativeTime } from "@mobile/features/feed/activityText";

function updateText(item: FriendUpdateItem, t: TFunction): string {
  switch (item.type) {
    case "watch_status": {
      const state = item.meta?.state;
      const label =
        typeof state === "string" && state in WATCH_STATUS_LABELS
          ? WATCH_STATUS_LABELS[state as keyof typeof WATCH_STATUS_LABELS]
          : null;
      return t("{{work}} の視聴ステータスを {{status}} に変更", {
        work: item.work?.title ?? t("作品"),
        status: label ? t(label) : t("視聴"),
      });
    }
    case "favorite_added":
      return t("{{work}} を推しに追加", {
        work: item.work?.title ?? t("作品"),
      });
    case "meishi_updated":
      return t("名刺を更新");
  }
}

export function FriendUpdatesSection({ uid }: { uid: string }) {
  const { t } = useTranslation();
  const updates = useFriendUpdates(uid);

  if (updates.isError) {
    return (
      <View className="mt-6 w-full self-start" testID="friend-updates-section">
        <Text className="text-sm font-semibold text-secondary">
          {t("最近")}
        </Text>
        <Text className="text-xs text-danger mt-1">
          {t("近況の取得に失敗しました")}
        </Text>
        <TouchableOpacity
          onPress={() => void updates.refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("近況を再読み込み")}
          className="mt-2 self-start rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5"
        >
          <Text className="text-xs text-secondary">{t("再試行")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const items = updates.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <View className="mt-6 w-full self-start" testID="friend-updates-section">
      <Text className="text-sm font-semibold text-secondary">{t("最近")}</Text>
      <View className="mt-2 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2">
        {items.map((item, index) => (
          <View
            key={item.id ?? `${item.type}-${item.createdAt}`}
            className={
              index > 0
                ? "py-2 border-t border-slate-100 dark:border-slate-800"
                : "py-2"
            }
            testID={`friend-update-${item.type}-${index}`}
          >
            <Text className="text-sm text-secondary">
              {updateText(item, t)}
            </Text>
            <Text className="mt-0.5 text-xs text-muted">
              {formatRelativeTime(item.createdAt, t)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
