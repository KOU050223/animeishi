import { useEffect } from "react";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useThemeColors } from "@mobile/lib/theme";

const PULSE_MS = 1100;
const PULSE_TO = 0.55;

export function Skeleton({
  className,
  style,
  muted = false,
  testID,
}: {
  className?: string;
  style?: StyleProp<ViewStyle>;
  muted?: boolean;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <View
      {...(className !== undefined ? { className } : {})}
      style={[
        { backgroundColor: muted ? colors.skeletonMuted : colors.skeleton },
        style,
      ]}
      testID={testID}
    />
  );
}

export function SkeletonGroup({
  accessibilityLabel,
  className,
  style,
  testID,
  children,
}: {
  accessibilityLabel?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.set(
      withRepeat(withTiming(PULSE_TO, { duration: PULSE_MS }), -1, true),
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reduceMotion]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      {...(className !== undefined ? { className } : {})}
      style={[style, pulseStyle]}
      {...(accessibilityLabel !== undefined
        ? {
            accessible: true,
            accessibilityLabel,
            accessibilityState: { busy: true },
          }
        : {})}
      testID={testID}
    >
      {children}
    </Animated.View>
  );
}
