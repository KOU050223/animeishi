type MenuPickerOption<T extends string | number> = {
  label: string;
  value: T;
  accessibilityLabel?: string;
};

export type MenuPickerProps<T extends string | number> = {
  testID?: string;
  accessibilityLabel: string;
  title: string;
  closeAccessibilityLabel: string;
  selectedValue: T;
  options: readonly MenuPickerOption<T>[];
  onValueChange: (value: T) => void;
};
