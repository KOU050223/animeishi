import { View } from "react-native";
import { ActivityFeedList } from "./ActivityFeedList";
import type { ActivityFeedListProps } from "./ActivityFeedList";

export function ActivityFeedSection(props: ActivityFeedListProps) {
  return (
    <View
      className="flex-1 bg-white dark:bg-slate-900"
      testID="activity-feed-section"
    >
      <ActivityFeedList {...props} />
    </View>
  );
}
