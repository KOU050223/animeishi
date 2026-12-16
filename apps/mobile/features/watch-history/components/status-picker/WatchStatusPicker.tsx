import type { ReactNode } from "react";
import type { WatchStatusPickerProps } from "./types";

export function WatchStatusPicker(_props: WatchStatusPickerProps): ReactNode {
  throw new Error(
    "WatchStatusPicker: プラットフォーム実装が解決されていません（.native / .web）",
  );
}
