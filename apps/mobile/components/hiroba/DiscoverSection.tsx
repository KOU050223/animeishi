import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SegmentedControl } from "@mobile/components/ui";
import { DiscoverWorkLists } from "@mobile/features/work-lists/components/DiscoverWorkLists";
import { DiscoverTierLists } from "@mobile/features/tier-lists/components/DiscoverTierLists";
import { DiscoverUsers } from "@mobile/features/users/components/DiscoverUsers";

const TARGETS = ["work-lists", "tier-lists", "users"] as const;
type DiscoverTarget = (typeof TARGETS)[number];

function isTarget(value: unknown): value is DiscoverTarget {
  return TARGETS.includes(value as DiscoverTarget);
}

export function DiscoverSection() {
  const router = useRouter();
  const params = useLocalSearchParams<{ target?: string }>();
  const target = isTarget(params.target) ? params.target : "work-lists";
  const setTarget = (next: DiscoverTarget) =>
    router.setParams({ target: next });

  return (
    <View className="flex-1" testID="hiroba-discover-section">
      <SegmentedControl
        items={[
          {
            label: "作品リスト",
            active: target === "work-lists",
            onPress: () => setTarget("work-lists"),
            testID: "hiroba-discover-target-work-lists",
          },
          {
            label: "Tier 表",
            active: target === "tier-lists",
            onPress: () => setTarget("tier-lists"),
            testID: "hiroba-discover-target-tier-lists",
          },
          {
            label: "名刺",
            active: target === "users",
            onPress: () => setTarget("users"),
            testID: "hiroba-discover-target-users",
          },
        ]}
      />
      {target === "work-lists" ? (
        <DiscoverWorkLists />
      ) : target === "tier-lists" ? (
        <DiscoverTierLists />
      ) : (
        <DiscoverUsers />
      )}
    </View>
  );
}
