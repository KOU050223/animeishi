import { Image } from "expo-image";
import { StyleSheet } from "react-native";

const STAMP_SOURCE = require("../../../assets/images/stamps/stamp-watched.png");

export function WatchedStamp({ testID }: { testID?: string }) {
  return (
    <Image
      source={STAMP_SOURCE}
      style={styles.stamp}
      contentFit="contain"
      accessible={false}
      pointerEvents="none"
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  stamp: {
    position: "absolute",
    right: 2,
    bottom: -2,
    width: 70,
    height: 70,
  },
});
