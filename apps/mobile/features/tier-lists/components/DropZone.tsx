import { useCallback, useEffect, useRef, type ReactNode } from "react";
import {
  View,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import type { DropZoneRegistry } from "./dropZones";

export type DropZoneProps = {
  zoneKey: string | null;
  registry: DropZoneRegistry;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  testID?: string;
};

export function DropZone({
  zoneKey,
  registry,
  style,
  children,
  testID,
}: DropZoneProps) {
  const ref = useRef<ViewInstance>(null);
  const aliveRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const measure = useCallback(
    function measure() {
      const requestedEpoch = registry.epoch();
      ref.current?.measureInWindow((x, y, width, height) => {
        if (!aliveRef.current) return;
        if (registry.epoch() !== requestedEpoch) {
          measure();
          return;
        }
        registry.register(zoneKey, { x, y, width, height });
      });
    },
    [registry, zoneKey],
  );

  useEffect(
    () => registry.registerMeasurer(zoneKey, measure),
    [measure, registry, zoneKey],
  );

  return (
    <View
      ref={ref}
      // collapsable={false} が無いと Android で View が最適化で消え、measureInWindow が効かない。
      collapsable={false}
      onLayout={measure}
      style={style}
      testID={testID}
    >
      {children}
    </View>
  );
}
