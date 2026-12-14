import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { getAppInfo } from "@mobile/lib/appInfo";
import { fetchMinAppVersion } from "./fetchAppRequirements";
import { useForceUpdateStore } from "./store";
import { isUpdateRequired } from "./version";

let latestCheck = 0;

async function check(): Promise<void> {
  // 起動時と復帰時の取得が重なったとき、先に始めた取得の結果で新しい判定を上書きしない
  const id = ++latestCheck;
  let minAppVersion: string | null;
  try {
    minAppVersion = await fetchMinAppVersion();
  } catch {
    // オフラインや API の障害では止めない（前回の判定を保つ）
    return;
  }
  if (id !== latestCheck) return;
  useForceUpdateStore
    .getState()
    .setRequired(isUpdateRequired(getAppInfo().appVersion, minAppVersion));
}

export function useForceUpdateCheck(): void {
  const lastState = useRef<string | null>(AppState.currentState);

  useEffect(() => {
    void check();
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && lastState.current === "background") {
        void check();
      }
      lastState.current = next;
    });
    return () => subscription.remove();
  }, []);
}
