import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";

export function MeishiSnapshotImage({
  uri,
  fallback,
  testID,
  accessibilityLabel,
  keepFallbackForA11y = false,
  onError,
}: {
  uri: string | null | undefined;
  fallback: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  keepFallbackForA11y?: boolean;
  onError?: () => void;
}) {
  const [state, setState] = useState({
    uri,
    loaded: false,
    failed: false,
    aspectRatio: 0,
  });
  if (state.uri !== uri) {
    setState({ uri, loaded: false, failed: false, aspectRatio: 0 });
  }
  const current =
    state.uri === uri
      ? state
      : { uri, loaded: false, failed: false, aspectRatio: 0 };

  if (!uri || current.failed) return <>{fallback}</>;

  return (
    <View testID={testID}>
      {current.loaded ? (
        keepFallbackForA11y ? (
          // 画面には出さずアクセシビリティツリーだけに残す
          // （opacity: 0 は読み上げ対象から外れない）。
          <View
            style={styles.a11yOnly}
            pointerEvents="none"
            testID="meishi-snapshot-a11y-fallback"
          >
            {fallback}
          </View>
        ) : null
      ) : (
        fallback
      )}
      <Image
        source={{ uri }}
        style={
          current.loaded && current.aspectRatio > 0
            ? [styles.snapshot, { aspectRatio: current.aspectRatio }]
            : styles.loading
        }
        // タップ領域の内側にある画像が web のネイティブドラッグで
        // pointercancel を起こしジェスチャを殺すのを防ぐ（issue #327）。
        draggable={false}
        cachePolicy="memory-disk"
        transition={150}
        {...(accessibilityLabel == null
          ? {}
          : { accessible: current.loaded, accessibilityLabel })}
        onLoad={(event) =>
          setState((s) =>
            s.uri === uri
              ? {
                  ...s,
                  loaded: true,
                  aspectRatio: event.source.width / event.source.height,
                }
              : s,
          )
        }
        onError={() => {
          setState((s) => (s.uri === uri ? { ...s, failed: true } : s));
          if (state.uri === uri) onError?.();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { position: "absolute", width: 1, height: 1, opacity: 0 },
  snapshot: {
    width: "100%",
    borderRadius: 16,
    overflow: "hidden",
    boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.15)",
  },
  a11yOnly: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    opacity: 0,
  },
});
