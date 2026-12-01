/**
 * 拡張子分割のフォールバック兼・型定義の集約点。
 *
 * バンドラー (Metro / webpack) は `./cardTap` の解決時に
 * cardTap.native.ts / cardTap.web.ts を優先して読み込むため、
 * 実行時にこのファイルが評価されることは基本的にない。
 * TypeScript が型を解決できるよう、シグネチャだけを宣言しておく。
 */
import type { UseCardTapProps } from "./types";

export const useCardTapProps: UseCardTapProps = () => {
  throw new Error("useCardTapProps はプラットフォーム別の実装で解決される");
};
