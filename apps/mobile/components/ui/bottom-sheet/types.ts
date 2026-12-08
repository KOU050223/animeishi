import type { ReactNode } from "react";

export type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  children: ReactNode;
  snapPoints?: ("half" | "full" | { fraction: number })[];
  scrimAccessibilityLabel?: string;
  closeButtonAccessibilityLabel?: string;
  testID?: string;
};
