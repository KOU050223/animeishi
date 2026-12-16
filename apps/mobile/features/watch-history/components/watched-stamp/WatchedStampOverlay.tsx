import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import stampWatched from "@mobile/assets/images/stamps/stamp-watched.png";
import { stampImpact } from "./stampImpact";

const STAMP_SIZE = 120;
const STAMP_MS = 600;
const IMPACT_MS = 90;

export function WatchedStampOverlay({
  testID,
  onDone,
}: {
  testID?: string;
  onDone?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const [visible, setVisible] = useState(true);

  const handleDone = useEffectEvent(() => {
    onDone?.();
  });

  useEffect(() => {
    if (reduceMotion) {
      progress.set(1);
    } else {
      progress.set(0);
      progress.set(
        withTiming(1, { duration: STAMP_MS, easing: Easing.linear }),
      );
    }
    const impactTimer = setTimeout(
      () => stampImpact(),
      reduceMotion ? 0 : IMPACT_MS,
    );
    const hideTimer = setTimeout(() => {
      setVisible(false);
      handleDone();
    }, STAMP_MS);
    return () => {
      clearTimeout(impactTimer);
      clearTimeout(hideTimer);
      cancelAnimation(progress);
    };
  }, [progress, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      progress.value,
      [0, IMPACT_MS / STAMP_MS, 0.5, 1],
      [0, 1, 1, 0],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(
      progress.value,
      [0, IMPACT_MS / STAMP_MS, 220 / STAMP_MS, 1],
      [1.45, 0.92, 1, 0.98],
      Extrapolation.CLAMP,
    );
    const rotation = interpolate(
      progress.value,
      [0, 220 / STAMP_MS, 1],
      [-18, -8, -8],
      Extrapolation.CLAMP,
    );
    return {
      opacity,
      transform: [{ scale }, { rotate: `${rotation}deg` }],
    };
  });

  if (!visible) return null;

  return (
    <Animated.View pointerEvents="none" style={styles.overlay} testID={testID}>
      <Animated.Image
        source={stampWatched}
        style={[
          styles.image,
          reduceMotion ? styles.staticStamp : animatedStyle,
        ]}
        resizeMode="contain"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  staticStamp: {
    opacity: 1,
    transform: [{ rotate: "-8deg" }],
  },
  image: {
    width: STAMP_SIZE,
    height: STAMP_SIZE,
  },
});
