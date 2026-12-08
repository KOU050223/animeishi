// Web: ブラウザの逆ジオコーディングは expo-location が提供しないため、
// 地名の自動取得は持たない。呼び出し側は手入力フォールバックを出す
import type { ResolvePlaceName } from "./types";

export const resolvePlaceName: ResolvePlaceName = async () => ({
  kind: "unavailable",
});
