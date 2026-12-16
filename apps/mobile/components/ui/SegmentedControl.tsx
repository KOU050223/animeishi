import { View, Text, TouchableOpacity } from "react-native";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { haptics } from "@mobile/lib/haptics";

export type SegmentItem = {
  label: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
};

export function SegmentedControl({
  items,
  className,
}: {
  items: SegmentItem[];
  className?: string;
}) {
  return (
    <View
      className={
        className ?? "mx-4 my-2 flex-row rounded-xl bg-surface-strong p-0.5"
      }
    >
      {items.map((item) => (
        <TouchableOpacity
          key={item.label}
          className={`flex-1 items-center rounded-[10px] px-3 py-1.5 ${
            item.active ? "bg-background shadow-sm" : ""
          }`}
          onPress={() => {
            if (!item.active) haptics.selection();
            item.onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={item.accessibilityLabel ?? item.label}
          accessibilityState={{ selected: item.active }}
          {...selectionAccessibilityProps(item.active)}
          testID={item.testID}
        >
          <View className="flex-row items-center gap-1">
            <Text
              className={`text-[13px] ${item.active ? "font-semibold text-foreground" : "font-medium text-muted"}`}
            >
              {item.label}
            </Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
}
