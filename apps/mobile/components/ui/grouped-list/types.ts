type GroupedListRow = {
  key: string;
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
};

type GroupedListSection = {
  key: string;
  title: string;
  rows: readonly GroupedListRow[];
};

export type GroupedListProps = {
  sections: readonly GroupedListSection[];
};
