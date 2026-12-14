import { View } from "react-native";
import { ActivityFeedList } from "./ActivityFeedList";
import type { ActivityFeedListProps } from "./ActivityFeedList";

export function ActivityFeedSection(props: ActivityFeedListProps) {
  return (
    <View className="flex-1 bg-background" testID="activity-feed-section">
      <ActivityFeedList {...props} />
    </View>
  );
}
