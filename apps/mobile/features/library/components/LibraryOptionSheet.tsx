import { TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { Text } from "@mobile/components/ui/Text";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useThemeColors } from "@mobile/lib/theme";

export type LibrarySheetOption<T> = {
  key: string;
  value: T;
  label: string;
  activeSubtitle?: string;
  accessibilityLabel: string;
  testID: string;
};

export function LibraryOptionSheet<T>({
  title,
  closeAccessibilityLabel,
  testID,
  options,
  selectedValue,
  footerNote,
  onSelect,
  onClose,
}: {
  title: string;
  closeAccessibilityLabel: string;
  testID: string;
  options: readonly LibrarySheetOption<T>[];
  selectedValue: T;
  footerNote?: string;
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  return (
    <BottomSheet
      visible
      onClose={onClose}
      scrimAccessibilityLabel={closeAccessibilityLabel}
      closeButtonAccessibilityLabel={closeAccessibilityLabel}
      testID={testID}
    >
      <View className="gap-2 px-5 pt-4 pb-8">
        <Text variant="headline" className="mb-1">
          {title}
        </Text>
        <View className="overflow-hidden rounded-card border border-border bg-surface">
          {options.map((option, index) => {
            const active = selectedValue === option.value;
            return (
              <TouchableOpacity
                key={option.key}
                className={`min-h-[50px] flex-row items-center justify-between px-4 ${
                  active ? "bg-primary-soft" : "bg-surface"
                }${index < options.length - 1 ? " border-b border-border-muted" : ""}`}
                onPress={() => onSelect(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                {...selectionAccessibilityProps(active)}
                accessibilityLabel={option.accessibilityLabel}
                testID={option.testID}
              >
                <View className="flex-row items-center gap-2">
                  <Text
                    variant="body"
                    className={active ? "font-bold" : "font-medium"}
                  >
                    {option.label}
                  </Text>
                  {active && option.activeSubtitle ? (
                    <Text variant="caption" tone="primary">
                      {option.activeSubtitle}
                    </Text>
                  ) : null}
                </View>
                {active ? (
                  <Ionicons name="checkmark" size={18} color={colors.primary} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
        {footerNote ? (
          <Text variant="caption" tone="muted" className="mt-1">
            {footerNote}
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}
