import { useCallback, useEffect, useState } from "react";
import { isMeishiComplete, missingMeishiCompletionSteps } from "./completion";
import type { MeishiCompletionStep } from "./completion";
import { defaultCard } from "./library";
import { loadMeishiLibrary } from "./storage";
import type { MeishiDocument } from "./types";
import { useFavoriteIdsQuery } from "@mobile/features/favorites/useFavorites";
import { useProfile } from "@mobile/features/me/useProfile";

export type MeishiCompletion = {
  missing: MeishiCompletionStep[];
  isComplete: boolean;
  isLoading: boolean;
  isError: boolean;
  document: MeishiDocument | null;
  reload: () => Promise<void>;
};

export function useMeishiCompletion(): MeishiCompletion {
  const {
    data: profile,
    isLoading: profileLoading,
    isError: profileError,
  } = useProfile();
  const {
    data: favorites,
    isLoading: favoritesLoading,
    isError: favoritesError,
  } = useFavoriteIdsQuery();
  const [document, setDocument] = useState<MeishiDocument | null>(null);
  const [docLoaded, setDocLoaded] = useState(false);
  const [docError, setDocError] = useState(false);

  const readLibrary = useCallback(async () => {
    try {
      const library = await loadMeishiLibrary();
      return {
        document: library ? (defaultCard(library)?.document ?? null) : null,
        error: false,
      };
    } catch {
      return { document: null, error: true };
    }
  }, []);

  const reload = useCallback(async () => {
    const result = await readLibrary();
    setDocument(result.document);
    setDocError(result.error);
    setDocLoaded(true);
  }, [readLibrary]);

  useEffect(() => {
    let cancelled = false;
    void readLibrary().then((result) => {
      if (cancelled) return;
      setDocument(result.document);
      setDocError(result.error);
      setDocLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [readLibrary]);

  const input = {
    profileImageUrl: profile?.profileImageUrl,
    username: profile?.username,
    favoritesCount: favorites?.annictWorkIds.length ?? 0,
    document,
  };
  const missing = missingMeishiCompletionSteps(input);

  return {
    missing,
    isComplete: isMeishiComplete(input),
    isLoading: profileLoading || favoritesLoading || !docLoaded,
    isError: profileError || favoritesError || docError,
    document,
    reload,
  };
}
