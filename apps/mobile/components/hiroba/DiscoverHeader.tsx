import { useState } from "react";
import { Pressable, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "@mobile/components/ui";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { haptics } from "@mobile/lib/haptics";
import { PcPageContainer } from "@mobile/components/layout/PageContainer";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";

export type DiscoverSort = "likes" | "new";

export function DiscoverHeader({
  totalCount,
  sort,
  onChangeSort,
  sortTestIdPrefix = "hiroba-discover-sort",
}: {
  totalCount: number | null;
  sort: DiscoverSort;
  onChangeSort: (next: DiscoverSort) => void;
  sortTestIdPrefix?: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { showSidebar } = useResponsiveLayout();
  const [sheetOpen, setSheetOpen] = useState(false);

  const currentLabel = sort === "likes" ? t("いいね順") : t("新着順");

  const selectSort = (next: DiscoverSort) => {
    setSheetOpen(false);
    if (next !== sort) {
      haptics.selection();
      onChangeSort(next);
    }
  };

  const headerRow = (
    <View
      className={`flex-row items-center justify-between pb-2 pt-1${
        showSidebar ? "" : " px-4"
      }`}
    >
      <Text variant="subhead" tone="muted" testID="hiroba-discover-count">
        {totalCount !== null ? t("{{count}} 件", { count: totalCount }) : ""}
      </Text>
      <Pressable
        className="flex-row items-center gap-1"
        onPress={() => setSheetOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t("並び順を変更（現在：{{label}}）", {
          label: currentLabel,
        })}
        hitSlop={8}
        testID={`${sortTestIdPrefix}-button`}
      >
        <Text variant="label" tone="primary" className="font-medium">
          {currentLabel}
        </Text>
        <Ionicons name="chevron-down" size={14} color={colors.primary} />
      </Pressable>
    </View>
  );

  return (
    <>
      {showSidebar ? <PcPageContainer>{headerRow}</PcPageContainer> : headerRow}

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        scrimAccessibilityLabel={t("並び順の選択を閉じる")}
      >
        <View className="px-4 pb-8 pt-4">
          <Text variant="subtitle">{t("並び替え")}</Text>
          <View className="mt-3 gap-2">
            {(
              [
                { value: "likes", label: t("いいね順") },
                { value: "new", label: t("新着順") },
              ] as const
            ).map((option) => {
              const active = sort === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  className={`flex-row items-center justify-between rounded-control border px-4 py-3 ${
                    active
                      ? "border-primary-border bg-primary-soft"
                      : "border-border bg-surface"
                  }`}
                  onPress={() => selectSort(option.value)}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  {...selectionAccessibilityProps(active)}
                  testID={`${sortTestIdPrefix}-${option.value}`}
                >
                  <Text
                    variant="body"
                    tone={active ? "primary" : "default"}
                    className={active ? "font-semibold" : undefined}
                  >
                    {option.label}
                  </Text>
                  {active ? (
                    <Ionicons
                      name="checkmark"
                      size={18}
                      color={colors.primary}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </BottomSheet>
    </>
  );
}
