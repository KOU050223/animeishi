import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text } from "@mobile/components/ui";
import { useActivityFeed } from "@mobile/features/feed/useActivityFeed";
import { groupActivityItems } from "@mobile/features/feed/groupActivityItems";
import {
  ActivityGroupRow,
  ActivityRow,
  FeedStatus,
} from "@mobile/features/feed/components/ActivityFeedList";

const HOME_ACTIVITY_LIMIT = 5;

export function HomeActivityPreview() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useActivityFeed();

  const allItems =
    isLoading || (isError && !data)
      ? []
      : (data?.pages.flatMap((page) => page.items) ?? []);
  const entries = groupActivityItems(allItems);
  const rows = entries.slice(0, HOME_ACTIVITY_LIMIT);

  return (
    <View testID="activity-feed-section">
      <View className="flex-row items-baseline justify-between">
        <Text variant="title">{t("フレンドの動き")}</Text>
        <Pressable
          onPress={() => router.push("/activity")}
          accessibilityRole="button"
          accessibilityLabel={t("フレンドの動きをすべて見る")}
          hitSlop={8}
          testID="home-activity-show-all"
        >
          <Text variant="body" tone="primary" className="font-medium">
            {t("すべて")}
          </Text>
        </Pressable>
      </View>

      <View
        className="mt-3 overflow-hidden rounded-sheet border border-border bg-surface"
        testID="home-activity-card"
      >
        {rows.length === 0 ? (
          <FeedStatus
            isLoading={isLoading}
            isError={isError && !data}
            onRetry={() => void refetch()}
          />
        ) : (
          rows.map((entry, index) => {
            const dividerClass =
              index === rows.length - 1
                ? "px-4"
                : "border-b border-border-muted px-4";
            return entry.kind === "group" ? (
              <ActivityGroupRow
                key={entry.key}
                items={entry.items}
                className={dividerClass}
              />
            ) : (
              <ActivityRow
                key={entry.key}
                item={entry.item}
                className={dividerClass}
              />
            );
          })
        )}
      </View>
    </View>
  );
}
