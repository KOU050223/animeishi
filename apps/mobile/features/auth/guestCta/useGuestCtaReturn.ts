import { useEffect, useLayoutEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { useRouter, useSegments } from "expo-router";
import type { Href } from "expo-router";
import { trackEvent } from "@/lib/events";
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
  const signedInRef = useRef(isSignedIn);
  useLayoutEffect(() => {
    signedInRef.current = isSignedIn;
  }, [isSignedIn]);

  useEffect(() => {
    const top = route.split("/")[0] ?? "";
    if (!isLoaded || !isSignedIn || IN_PROGRESS_SEGMENTS.has(top)) return;
    void consumePendingReturn().then((path) => {
      if (!path || !signedInRef.current) return;
      trackEvent("guest_cta_return", { source: "profile" });
      const href: unknown = path;
      router.push(href as Href);
    });
  }, [isLoaded, isSignedIn, route, router]);
}
