import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { clearQueryCache } from "@mobile/lib/queryClient";

async function signOutAndClearQueryCache(
  signOut: () => Promise<void>,
): Promise<void> {
  try {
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
