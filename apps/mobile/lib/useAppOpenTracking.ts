import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { trackEvent } from "@mobile/lib/events";

export function useAppOpenTracking(): void {
  const lastState = useRef<string | null>(AppState.currentState);

  useEffect(() => {
    trackEvent("app_open");
    const subscription = AppState.addEventListener("change", (next) => {
      // iOS の inactive（通知センター表示など）からの戻りは復帰に数えない。
      if (next === "active" && lastState.current === "background") {
        trackEvent("app_open");
      }
      lastState.current = next;
    });
    return () => subscription.remove();
  }, []);
}
