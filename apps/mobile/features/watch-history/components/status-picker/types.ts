import type { RefObject } from "react";
import type { ViewInstance } from "react-native";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";

type WatchStatusPickerWork = {
  annictWorkId: number;
  title: string;
  hostedImageUrl?: string | null | undefined;
};

export type WatchStatusPickerProps = {
  visible: boolean;
  anchorRef: RefObject<ViewInstance | null>;
  work: WatchStatusPickerWork;
  currentState: WatchState | null;
  onClose: () => void;
  onClosed?: () => void;
  onSelect: (state: WatchState) => void;
  onClear: () => void;
  onOpenDetails: () => void;
  testID?: string;
};
