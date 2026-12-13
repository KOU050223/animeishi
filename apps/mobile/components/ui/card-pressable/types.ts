import type { ReactNode } from "react";
import type { AccessibilityRole, StyleProp, ViewStyle } from "react-native";

export type CardPressableProps = {
  children: ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel: string;
  accessibilityRole?: Exclude<AccessibilityRole, "link">;
  testID?: string;
};

export type CardPressableActionProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};
