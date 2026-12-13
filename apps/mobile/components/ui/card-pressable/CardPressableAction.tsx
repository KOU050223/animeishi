import { View } from "react-native";
import type { CardPressableActionProps } from "./types";

/**
 * CardPressable の中に置く、カードとは別に押せる要素（お気に入り・サムネイル等）。
 * Web の CardPressable はコンテンツのクリックを下のカードに通すため、
 * ここで包んだ部分だけクリックを受け取れるようにする。
 */
export function CardPressableAction({
  children,
  style,
}: CardPressableActionProps) {
  return (
    <View pointerEvents="auto" style={style}>
      {children}
    </View>
  );
}
