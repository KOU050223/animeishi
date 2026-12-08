import type { GestureResponderEvent } from "react-native";
import type { TierItem } from "../../types";

type CardTapViewProps = {
  onTouchStart?: (event: GestureResponderEvent) => void;
  onTouchEnd?: (event: GestureResponderEvent) => void;
  onTouchCancel?: (event: GestureResponderEvent) => void;
  onMouseDown?: (event: unknown) => void;
  onMouseUp?: (event: unknown) => void;
};

export type UseCardTapProps = (
  onPress: ((item: TierItem) => void) | undefined,
  item: TierItem,
) => CardTapViewProps;
