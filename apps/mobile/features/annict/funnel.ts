import { useCallback, useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useAuth } from "@clerk/expo";
import {
  ANNICT_FUNNEL_ATTRS,
  ANNICT_FUNNEL_EVENT,
  type AnnictFunnelResult,
  type AnnictFunnelStep,
  type AnnictFunnelSurface,
  trackEventAttributes,
} from "@animeishi/observability";
import { flushTrackedEvents, trackEvent } from "@mobile/lib/events";

export type AnnictFunnelInput = {
  step: AnnictFunnelStep;
  surface?: AnnictFunnelSurface | undefined;
  userId?: string | null | undefined;
  result?: AnnictFunnelResult | undefined;
  reason?: string | undefined;
};

export function trackAnnictFunnel(input: AnnictFunnelInput): void {
  const attributes: Record<string, string> = {
    [ANNICT_FUNNEL_ATTRS.step]: input.step,
    platform: Platform.OS,
  };
  if (input.surface) {
    attributes[ANNICT_FUNNEL_ATTRS.surface] = input.surface;
  }
  if (input.result) {
    attributes[ANNICT_FUNNEL_ATTRS.result] = input.result;
  }
  if (input.reason) {
    attributes[ANNICT_FUNNEL_ATTRS.reason] = input.reason;
  }
  trackEvent(ANNICT_FUNNEL_EVENT, attributes, {
    userId: input.userId,
    fallbackToContextUser: false,
    userKeyAttr: ANNICT_FUNNEL_ATTRS.userKey,
    autoAttributes: false,
    rateLimitKey: `${ANNICT_FUNNEL_EVENT}:${input.step}`,
  });
  if (input.step === "oauth_result" && input.result === "success") {
    trackEvent(
      "annict_connect_complete",
      input.surface
        ? trackEventAttributes({ surface: input.surface })
        : undefined,
      { userId: input.userId ?? undefined },
    );
  }
}

export async function flushAnnictFunnel(): Promise<void> {
  await flushTrackedEvents();
}

export function useAnnictFunnel(surface: AnnictFunnelSurface) {
  const { userId } = useAuth();
  const userIdRef = useRef(userId);
  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);
  return useCallback(
    (
      step: AnnictFunnelStep,
      extra?: { result?: AnnictFunnelResult; reason?: string },
    ) => {
      trackAnnictFunnel({
        step,
        surface,
        userId: userIdRef.current ?? undefined,
        result: extra?.result,
        reason: extra?.reason,
      });
    },
    [surface],
  );
}
