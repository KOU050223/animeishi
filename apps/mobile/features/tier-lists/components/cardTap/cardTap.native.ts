import { useRef } from "react";
import type { UseCardTapProps } from "./types";

// タップとみなす指離しの上限（ms・px）。
const TAP_MAX_MS = 400;
const TAP_MAX_DISTANCE = 10;

/**
 * iOS/Android: RN 自身のタッチイベントでタップを検出する。
 *
 * pan（react-native-gesture-handler）のコールバック経由や Gesture.Race との
 * 併用では発動しない環境があるのに対し、こちらはジェスチャの成否に関わらず
 * 指の情報が届く受け身のリスナーなので、ドラッグと独立にタップだけを拾える。
 *
 * 移動量は locationX/locationY ではなく pageX/pageY（画面基準）で見る。
 * カード基準の座標だと、カードの上から指で盤面をスクロールしたときに
 * カードも指と一緒に動いて移動量 0 と判定され、誤ってメニューが開くため。
 */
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
    // スクロールにジェスチャを譲るなどでキャンセルされたときは
    // 開始地点を捨てる。残ったままだと次の touchEnd だけで
    // タップ成立と誤判定することがある。
    onTouchCancel: () => {
      touchStartRef.current = null;
    },
  };
};
