import type { RefObject } from "react";
import type { ViewInstance } from "react-native";

/**
 * target の View は collapsable={false} で描画されていること
 * （Android で View がフラット化されると captureRef が失敗するため）。
 */
export type SaveReceivedMeishi = (input: {
  imageUrl: string;
  target: RefObject<ViewInstance | null>;
  title: string;
}) => Promise<void>;
