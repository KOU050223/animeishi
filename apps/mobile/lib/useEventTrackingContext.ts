import { useEffect } from "react";
import { useAuth } from "@clerk/expo";
import { useSegments } from "expo-router";
import { setEventContext } from "@mobile/lib/events";

export function useEventTrackingContext(): void {
  const { userId } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    setEventContext({ userId });
  }, [userId]);

  useEffect(() => {
    // pathname ではなく segments を使う。動的セグメントがルート定義側の
    // "[uid]" 表記で返るため、screen 属性に実値（他人の uid 等）が載らない。
    const screen = segments.filter((s) => !s.startsWith("(")).join("/");
    setEventContext({ screen: screen || "index" });
  }, [segments]);
}
