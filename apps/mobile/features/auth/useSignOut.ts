import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { clearQueryCache } from "@mobile/lib/queryClient";
import { clearMeishiDocument } from "@mobile/features/meishi/storage";
import { unregisterThisDevice } from "@mobile/features/notifications/pushTokenRegistration";

async function signOutAndClearQueryCache(
  signOut: () => Promise<void>,
): Promise<void> {
  try {
    // サインアウト後は認証できず消せないので、先にこの端末のトークンを消す。
    await unregisterThisDevice();
    await signOut();
  } finally {
    await clearQueryCache();
    await clearMeishiDocument();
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
      void clearMeishiDocument();
    }
  }, [isLoaded, userId]);
}
