import { useState } from "react";
import {
  ScrollView,
  Text as RNText,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { haptics } from "@mobile/lib/haptics";
import { PcPageContainer } from "@mobile/components/layout/PageContainer";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { DiscoverAll } from "@mobile/components/hiroba/DiscoverAll";
import type { DiscoverSort } from "@mobile/components/hiroba/DiscoverHeader";
import { DiscoverWorkLists } from "@mobile/features/work-lists/components/DiscoverWorkLists";
import { DiscoverTierLists } from "@mobile/features/tier-lists/components/DiscoverTierLists";
import { DiscoverUsers } from "@mobile/features/users/components/DiscoverUsers";

const TARGETS = ["all", "work-lists", "tier-lists", "users"] as const;
type DiscoverTarget = (typeof TARGETS)[number];

function isTarget(value: unknown): value is DiscoverTarget {
  return TARGETS.includes(value as DiscoverTarget);
}

export function DiscoverSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const { showSidebar } = useResponsiveLayout();
  const params = useLocalSearchParams<{ target?: string }>();
  const target: DiscoverTarget = isTarget(params.target)
    ? params.target
    : "all";
  const [sort, setSort] = useState<DiscoverSort>("likes");
  const setTarget = (next: DiscoverTarget) => {
    if (next !== target) haptics.selection();
    router.setParams({ target: next });
  };

  const chips: {
    value: DiscoverTarget;
    label: string;
    testID: string;
  }[] = [
    {
      value: "all",
      label: t("すべて"),
      testID: "hiroba-discover-target-all",
    },
    {
      value: "work-lists",
      label: t("作品リスト"),
      testID: "hiroba-discover-target-work-lists",
    },
    {
      value: "tier-lists",
      label: t("Tier 表"),
      testID: "hiroba-discover-target-tier-lists",
    },
    {
      value: "users",
      label: t("名刺"),
      testID: "hiroba-discover-target-users",
    },
  ];

  const chipElements = chips.map((chip) => {
    const active = target === chip.value;
    return (
      <TouchableOpacity
        key={chip.value}
        className={`h-8 items-center justify-center rounded-pill px-3 ${
          active ? "bg-foreground" : "border border-border bg-surface"
        }`}
        onPress={() => setTarget(chip.value)}
        accessibilityRole="button"
        accessibilityLabel={chip.label}
        accessibilityState={{ selected: active }}
        {...selectionAccessibilityProps(active)}
        testID={chip.testID}
      >
        <RNText
          className={`text-label font-semibold ${
            active ? "text-on-foreground" : "text-foreground"
          }`}
        >
          {chip.label}
        </RNText>
      </TouchableOpacity>
    );
  });

  return (
    <View className="flex-1" testID="hiroba-discover-section">
      {showSidebar ? (
        <PcPageContainer className="pb-2 pt-2">
          <View className="flex-row flex-wrap items-center gap-2">
            {chipElements}
          </View>
        </PcPageContainer>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="grow-0"
          contentContainerClassName="flex-row gap-2 px-4 py-2"
        >
          {chipElements}
        </ScrollView>
      )}
      {target === "all" ? (
        <DiscoverAll sort={sort} onChangeSort={setSort} />
      ) : target === "work-lists" ? (
        <DiscoverWorkLists sort={sort} onChangeSort={setSort} />
      ) : target === "tier-lists" ? (
        <DiscoverTierLists sort={sort} onChangeSort={setSort} />
      ) : (
        <DiscoverUsers sort={sort} onChangeSort={setSort} />
      )}
    </View>
  );
}
