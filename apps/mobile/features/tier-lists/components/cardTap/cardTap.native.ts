import { useRef } from "react";
import type { UseCardTapProps } from "./types";

const TAP_MAX_MS = 400;
const TAP_MAX_DISTANCE = 10;

export const useCardTapProps: UseCardTapProps = (onPress, item) => {
  const touchStartRef = useRef<{ at: number; x: number; y: number } | null>(
    null,
  );
  if (!onPress) {
    return {};
  }
  return {
    onTouchStart: (event) => {
      const touch = event.nativeEvent;
      touchStartRef.current = {
        at: Date.now(),
        x: touch.pageX,
        y: touch.pageY,
      };
    },
    onTouchEnd: (event) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start) {
        return;
      }
      const touch = event.nativeEvent;
      if (
        Date.now() - start.at <= TAP_MAX_MS &&
        Math.abs(touch.pageX - start.x) <= TAP_MAX_DISTANCE &&
        Math.abs(touch.pageY - start.y) <= TAP_MAX_DISTANCE
      ) {
        onPress(item);
      }
    },
    onTouchCancel: () => {
      touchStartRef.current = null;
    },
  };
};
