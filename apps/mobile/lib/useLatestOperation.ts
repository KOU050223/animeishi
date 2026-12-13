import { useCallback, useRef } from "react";

/**
 * 連続して始めた非同期操作のうち、最後に始めたものの結果だけを画面に反映する。
 * `begin()` が返す関数は、その操作のあとに別の操作が始まっていれば false を返す。
 */
export function useLatestOperation(): () => () => boolean {
  const seq = useRef(0);
  return useCallback(() => {
    const op = ++seq.current;
    return () => seq.current === op;
  }, []);
}
