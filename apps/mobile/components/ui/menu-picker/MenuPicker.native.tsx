import { Host, Picker } from "@expo/ui";
import { useColorScheme } from "react-native";
import type { MenuPickerProps } from "./types";

export function MenuPicker<T extends string | number>({
  testID,
  accessibilityLabel,
  selectedValue,
  options,
  onValueChange,
}: MenuPickerProps<T>) {
  const colorScheme = useColorScheme() ?? undefined;
  return (
    <Host
      matchContents
      accessibilityLabel={accessibilityLabel}
      {...(colorScheme !== undefined ? { colorScheme } : {})}
    >
      <Picker
        selectedValue={selectedValue}
        onValueChange={onValueChange}
        {...(testID ? { testID: `${testID}-button` } : {})}
      >
        {options.map((option) => (
          <Picker.Item
            key={String(option.value)}
            label={option.label}
            value={option.value}
          />
        ))}
      </Picker>
    </Host>
  );
}
