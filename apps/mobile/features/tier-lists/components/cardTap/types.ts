/**
 * カードのタップ検出の共通インターフェース。
 *
 * 実装は拡張子分割で切り替わる:
 * - cardTap.native.ts ... iOS/Android (RN のタッチイベントで指の動きを見る)
 * - cardTap.web.ts    ... Web (DOM の click)
 *
 * 呼び出し側は常に `./cardTap`（index.ts）から import する。
 */
import type { GestureResponderEvent } from "react-native";
import type { TierItem } from "../../types";

// カードの内側の View にスプレッドするタップ検出用の props。
// 外部から名前で参照する必要はないため export しない（knip）。
type CardTapViewProps = {
  onTouchStart?: (event: GestureResponderEvent) => void;
  onTouchEnd?: (event: GestureResponderEvent) => void;
  onTouchCancel?: (event: GestureResponderEvent) => void;
  // react-native-web は mouse イベントを DOM 要素にそのままフォワードする。
  onMouseDown?: (event: unknown) => void;
  onMouseUp?: (event: unknown) => void;
};

/**
 * カードをタップしたとき onPress を呼ぶための props を返す。
 * onPress が無いボード（閲覧専用など）では空の props を返す。
 */
export type UseCardTapProps = (
  onPress: ((item: TierItem) => void) | undefined,
  item: TierItem,
) => CardTapViewProps;
