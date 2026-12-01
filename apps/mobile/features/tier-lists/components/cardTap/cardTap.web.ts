import { useRef } from "react";
import type { UseCardTapProps } from "./types";

// タップとみなす押し離しの上限（ms・px）。native と同じ基準に揃える。
const TAP_MAX_MS = 400;
const TAP_MAX_DISTANCE = 10;

/**
 * Web: マウスクリックでは onTouchStart/onTouchEnd が発火しないため、
 * DOM の mouse イベントで開く。onMouseDown/onMouseUp は react-native-web が
 * DOM 要素にそのままフォワードする（forwardedProps の許可リスト入り）。
 *
 * click ではなく down/up で移動量を見るのは、ドラッグ操作の最後に
 * 同じ要素の上で指を離しても click が発火してしまい、ドラッグのたびに
 * メニューが開いてしまうため。
 */
export const useCardTapProps: UseCardTapProps = (onPress, item) => {
  const pressStartRef = useRef<{ at: number; x: number; y: number } | null>(
    null,
  );
  if (!onPress) {
    return {};
  }
  return {
    onMouseDown: (event) => {
      const mouse = event as { clientX: number; clientY: number };
      pressStartRef.current = {
        at: Date.now(),
        x: mouse.clientX,
        y: mouse.clientY,
      };
    },
    onMouseUp: (event) => {
      const start = pressStartRef.current;
      pressStartRef.current = null;
      if (!start) {
        return;
      }
      const mouse = event as { clientX: number; clientY: number };
      if (
        Date.now() - start.at <= TAP_MAX_MS &&
        Math.abs(mouse.clientX - start.x) <= TAP_MAX_DISTANCE &&
        Math.abs(mouse.clientY - start.y) <= TAP_MAX_DISTANCE
      ) {
        onPress(item);
      }
    },
  };
};
