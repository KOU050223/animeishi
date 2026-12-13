import { initialWindowMetrics } from "react-native-safe-area-context";

/**
 * RN の Modal で下から出すシートの下余白。Modal の中は SafeAreaProvider の外で
 * useSafeAreaInsets が 0 を返し、タブバーの inset も効かないので、ウィンドウの
 * inset を直接足す（固定値だけではホームインジケータに掛かる。#462）。
 */
export function modalSheetBottomPadding(base: number): number {
  return base + (initialWindowMetrics?.insets.bottom ?? 0);
}
