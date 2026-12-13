import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Image, type ImageLoadEventData } from "expo-image";
import { WORK_IMAGE_RETRY_DELAYS_MS } from "@animeishi/shared";
import { apiUrl } from "@mobile/lib/apiUrl";

const DEFAULT_TRANSITION_MS = 200;

/**
 * 失敗レスポンスが HTTP キャッシュ（ブラウザ / expo-image / CF edge）に
 * 残っていると、同じ URL の再試行はキャッシュされた失敗を即座に返す。
 * 試行ごとにキーを変えて必ずオリジンへ行かせる。
 * 外部 URL は署名付きクエリを持ち得る（余計なクエリ追加で署名が壊れて
 * 再試行が必ず失敗する）ため、バスターは自前の画像プロキシに限定する。
 */
function retryUri(uri: string, attempt: number): string {
  if (attempt === 0 || !uri.startsWith(`${apiUrl}/images/`)) return uri;
  const sep = uri.includes("?") ? "&" : "?";
  return `${uri}${sep}r=${attempt}`;
}

export function WorkImage({
  uri,
  style,
  placeholder,
  loadingPlaceholder,
  accessibilityLabel,
  transition = DEFAULT_TRANSITION_MS,
  onFirstLoadSettled,
  onLoad,
}: {
  uri: string | null | undefined;
  style: StyleProp<ViewStyle>;
  placeholder: ReactNode;
  loadingPlaceholder?: ReactNode;
  accessibilityLabel?: string;
  transition?: number;
  /**
   * uri ごとに、最初の読み込みが成功か失敗で終わった時点で 1 回だけ呼ぶ。
   * 再試行の分は呼ばない（撮影用の画面が、画像が出揃ったかを数えるのに使う）。
   */
  onFirstLoadSettled?: () => void;
  onLoad?: (event: ImageLoadEventData) => void;
}) {
  const [state, setState] = useState({
    uri,
    attempt: 0,
    waiting: false,
    failed: false,
    loaded: false,
  });
  if (state.uri !== uri) {
    setState({ uri, attempt: 0, waiting: false, failed: false, loaded: false });
  }
  const current =
    state.uri === uri
      ? state
      : { uri, attempt: 0, waiting: false, failed: false, loaded: false };

  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    [],
  );

  const settledUri = useRef<string | null | undefined>(undefined);
  const onImageLoadEnd = () => {
    if (settledUri.current === uri) return;
    settledUri.current = uri;
    onFirstLoadSettled?.();
  };

  if (!uri || current.failed) return <>{placeholder}</>;

  const onError = () => {
    if (current.attempt >= WORK_IMAGE_RETRY_DELAYS_MS.length) {
      setState({
        uri,
        attempt: current.attempt,
        waiting: false,
        failed: true,
        loaded: false,
      });
      return;
    }
    // 待機中は壊れた img 要素を画面に残さない（web で alt+破損アイコンが
    // 出るのを防ぐ）ため、タイマー発火までは placeholder だけにする。
    const failingUri = uri;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => {
      setState((s) =>
        s.uri === failingUri
          ? {
              uri: failingUri,
              attempt: s.attempt + 1,
              waiting: false,
              failed: false,
              loaded: false,
            }
          : s,
      );
    }, WORK_IMAGE_RETRY_DELAYS_MS[current.attempt]);
    setState({
      uri: failingUri,
      attempt: current.attempt,
      waiting: true,
      failed: false,
      loaded: false,
    });
  };

  return (
    <View style={[style, styles.frame]}>
      <View style={StyleSheet.absoluteFill}>
        {current.loaded ? placeholder : (loadingPlaceholder ?? placeholder)}
      </View>
      {current.waiting ? null : (
        <Image
          source={{ uri: retryUri(uri, current.attempt) }}
          style={StyleSheet.absoluteFill}
          // web での既定値 draggable=true のままだと、画像を含むカードの
          // ドラッグ操作にブラウザのネイティブドラッグが割り込み pointercancel で
          // ジェスチャが死ぬ（issue #327）。RN の Image（draggable=false 既定）と
          // 同じ扱いにするため明示的に無効化する。
          draggable={false}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={transition}
          onError={onError}
          onLoad={(event) => {
            setState((s) => (s.uri === uri ? { ...s, loaded: true } : s));
            onLoad?.(event);
          }}
          onLoadEnd={onImageLoadEnd}
          {...(accessibilityLabel !== undefined ? { accessibilityLabel } : {})}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden" },
});
