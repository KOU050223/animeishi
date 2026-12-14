import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { clearQueryCache } from "@mobile/lib/queryClient";
import {
  hasRegisteredDevice,
  unregisterThisDevice,
} from "@mobile/features/notifications/pushTokenRegistration";

async function signOutAndClearQueryCache(
  signOut: () => Promise<void>,
): Promise<void> {
  try {
    // サインアウト後は認証できず消せないので、先にこの端末のトークンを消す。
    if (hasRegisteredDevice()) await unregisterThisDevice();
    await signOut();
  } finally {
    await clearQueryCache();
  }
}

export function useSignOut(): () => Promise<void> {
  const { signOut } = useAuth();
  return () => signOutAndClearQueryCache(signOut);
}

export function useClearQueryCacheOnSignOut(): void {
  const { isLoaded, userId } = useAuth();
  const previousUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    const previous = previousUserId.current;
    previousUserId.current = userId ?? null;
    if (previous && previous !== userId) {
      void clearQueryCache();
    }
  }, [isLoaded, userId]);
}
