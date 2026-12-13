import { StyleSheet, TouchableOpacity, View } from "react-native";
import type { CardPressableProps } from "./types";

// react-native-web は accessibilityRole="button" を <button> 要素にし、
// <button> は他のボタンを子に持てない。そのため Web では、カード全体に
// 重なる透明な <button> を最下層に敷き、コンテンツを pointer-events:none で
// 上に重ねる。カード内の押せる要素は CardPressableAction で包んで戻す。
// コンテンツのラッパーは display:contents にして、style の並べ方
// （flexDirection・gap など）がそのまま子に効くようにする。ラッパーの箱が
// 消えても子が <button> より上に描かれるのは、RNW の View / Text が既定で
// position:relative を持つため。
export function CardPressable({
  children,
  onPress,
  style,
  accessibilityLabel,
  accessibilityRole = "button",
  testID,
}: CardPressableProps) {
  return (
    <View style={style}>
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        onPress={onPress}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      />
      <View pointerEvents="none" style={styles.contents}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contents: { display: "contents" },
});
