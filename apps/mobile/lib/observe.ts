import { useEffect } from "react";
import type { ComponentType } from "react";
import { resolveEnvironment } from "@animeishi/observability";

type ExpoObserve = typeof import("expo-observe");

// Expo Go には ExpoObserve ネイティブモジュールが無い。expo-observe は
// トップレベルで requireNativeModule を呼ぶため、静的 import すると
// 読み込み時点で例外になり Expo Go でアプリが起動しなくなる。
// ネイティブモジュールを含むビルドだけ動的に読み込み、それ以外
// （Expo Go・モジュール未含の古い development build）は計測なしで動かす。
function loadObserve(): ExpoObserve | null {
  try {
    return require("expo-observe");
  } catch {
    return null;
  }
}

const observe = loadObserve();

const useObserveHook: ExpoObserve["useObserve"] =
  observe?.useObserve ?? (() => ({ markInteractive: () => {} }));

// app/_layout.tsx のモジュールスコープから一度だけ呼ぶ。Observe.configure は
// 呼ぶたびに設定全体を置き換え、画面マウント後に integrations を変えると
// 例外になるため、設定はこの呼び出し 1 回に集約する。
export function configureObserve() {
  observe?.Observe.configure({
    environment: resolveEnvironment(process.env.EXPO_PUBLIC_ENVIRONMENT),
    integrations: {
      "expo-router": { filteredParams: ["code", "state", "uid"] },
    },
    errorHandlingEnabled: false,
  });
}

export function wrapWithObserveRoot<P extends Record<string, unknown>>(
  Component: ComponentType<P>,
): ComponentType<P> {
  return observe ? observe.ObserveRoot.wrap(Component) : Component;
}

export function useMarkScreenInteractive() {
  const { markInteractive } = useObserveHook();
  useEffect(() => {
    markInteractive();
  }, [markInteractive]);
}
