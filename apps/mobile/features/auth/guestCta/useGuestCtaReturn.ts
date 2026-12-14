import { useEffect } from "react";
import { useAuth } from "@clerk/expo";
import { useRouter, useSegments } from "expo-router";
import { trackEvent } from "@mobile/lib/events";
import { returnSource, toReturnHref } from "./pendingReturn";
import { consumePendingReturn } from "./storage";

const IN_PROGRESS_SEGMENTS = new Set([
  "(auth)",
  "onboarding",
  "passkey-prompt",
  "annict",
]);

export function useGuestCtaReturn(): void {
  const { isLoaded, isSignedIn } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const route = segments.join("/");

  useEffect(() => {
    const top = route.split("/")[0] ?? "";
    if (!isLoaded || !isSignedIn || IN_PROGRESS_SEGMENTS.has(top)) return;
    let active = true;
    void consumePendingReturn().then((path) => {
      if (!active || !path) return;
      const href = toReturnHref(path);
      if (!href) return;
      trackEvent("guest_cta_return", { source: returnSource(path) });
      router.push(href);
    });
    return () => {
      active = false;
    };
  }, [isLoaded, isSignedIn, route, router]);
}
