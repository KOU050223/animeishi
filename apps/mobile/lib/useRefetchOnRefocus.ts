import { useCallback, useEffect, useRef } from "react";
import { useFocusEffect } from "expo-router";

/**
 * 画面に戻ってきたとき（2 回目以降のフォーカス）だけ onRefocus を呼ぶ。
 * タブ切替では画面のマウントが維持されて stale のまま残るため、戻ったときに
 * 取り直す。初回のフォーカスはマウント時の取得と重なるので呼ばない。
 */
export function useRefetchOnRefocus(onRefocus: () => void): void {
  const hasFocused = useRef(false);
  // useFocusEffect はコールバックの参照が変わると購読し直す（そのたびに
  // 「フォーカスした」扱いになる）ので、最新の onRefocus は ref で読む。
  const latest = useRef(onRefocus);
  useEffect(() => {
    latest.current = onRefocus;
  });
  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) latest.current();
      hasFocused.current = true;
    }, []),
  );
}
