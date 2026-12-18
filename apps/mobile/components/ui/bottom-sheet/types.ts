import type { ReactNode } from "react";

export type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  children: ReactNode;
  snapPoints?: ("half" | "full" | { fraction: number })[];
  scrimAccessibilityLabel?: string;
  closeButtonAccessibilityLabel?: string;
  /**
   * Web での表示形式。既定は "sheet"（画面下からのボトムシート）。
   * "dialog" は画面中央のダイアログとして表示する（ネイティブでは無視される）。
   */
  webPresentation?: "sheet" | "dialog";
  /** Web の "dialog" 表示時の最大幅（px）。既定は 880。 */
  webDialogMaxWidth?: number;
  testID?: string;
};
