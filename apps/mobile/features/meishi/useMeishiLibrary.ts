import { useCallback, useEffect, useState } from "react";
import { MEISHI_MAX_CARDS } from "@animeishi/shared";
import {
  addCard as addCardOp,
  defaultCard,
  duplicateCard as duplicateCardOp,
  emptyLibrary,
  removeCard as removeCardOp,
  setDefaultCard,
  updateCardDocument as updateCardDocumentOp,
} from "./library";
import {
  loadMeishiLibrary,
  subscribeMeishiLibrary,
  updateMeishiLibrary,
  type MeishiLibraryUpdate,
} from "./storage";
import {
  clearPendingSnapshotRepublish,
  pushCardToServer,
  pushDefaultToServer,
  pushDeleteToServer,
  syncMeishiLibrary,
} from "./sync";
import type { MeishiCardData, MeishiDocument, MeishiLibrary } from "./types";

export function useMeishiLibrary() {
  const [library, setLibrary] = useState<MeishiLibrary>(() => emptyLibrary());
  const [loaded, setLoaded] = useState(false);

  const applyUpdate = async <T>(
    updater: (lib: MeishiLibrary) => MeishiLibraryUpdate<T>,
  ) => {
    const { library: next, result } = await updateMeishiLibrary(updater);
    setLibrary(next);
    return result;
  };

  const reload = useCallback(async () => {
    const persisted = await loadMeishiLibrary();
    setLibrary(persisted ?? emptyLibrary());
    setLoaded(true);
    void syncMeishiLibrary();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeMeishiLibrary((next) => {
      if (!cancelled) setLibrary(next);
    });
    void loadMeishiLibrary().then((persisted) => {
      if (cancelled) return;
      setLibrary(persisted ?? emptyLibrary());
      setLoaded(true);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const addCard = async (document: MeishiDocument): Promise<MeishiCardData> => {
    const card = await applyUpdate((lib) => {
      const r = addCardOp(lib, document);
      return { library: r.library, result: r.card };
    });
    await pushCardToServer(card.id);
    return card;
  };

  const duplicateCard = async (id: string): Promise<MeishiCardData | null> => {
    const card = await applyUpdate((lib) => {
      const r = duplicateCardOp(lib, id);
      return {
        library: r ? r.library : lib,
        result: r ? r.card : null,
      };
    });
    if (card) {
      await pushCardToServer(card.id);
    }
    return card;
  };

  const removeCard = async (id: string) => {
    const { hadRevision, wasLimitExceeded } = await applyUpdate((lib) => {
      const target = lib.cards.find((c) => c.id === id);
      return {
        library: removeCardOp(lib, id),
        result: {
          hadRevision: target?.revision !== undefined,
          wasLimitExceeded: Boolean(lib.limitExceededOnSync),
        },
      };
    });
    if (hadRevision) {
      const deleted = await pushDeleteToServer(id);
      if (deleted && wasLimitExceeded) {
        void syncMeishiLibrary();
      }
    }
  };

  const setDefault = async (id: string) => {
    const changed = await applyUpdate((lib) => {
      const next = setDefaultCard(lib, id);
      return { library: next, result: next !== lib };
    });
    if (changed) {
      await pushDefaultToServer(id);
    }
  };

  const updateCardDocument = async (id: string, document: MeishiDocument) => {
    await applyUpdate((lib) => ({
      library: updateCardDocumentOp(lib, id, document),
      result: undefined,
    }));
    await pushCardToServer(id);
  };

  return {
    library,
    loaded,
    cards: library.cards,
    defaultCard: defaultCard(library),
    isAtCardLimit: library.cards.length >= MEISHI_MAX_CARDS,
    limitExceededOnSync: Boolean(library.limitExceededOnSync),
    pendingSnapshotRepublish: Boolean(library.pendingSnapshotRepublish),
    clearPendingSnapshotRepublish,
    reload,
    addCard,
    duplicateCard,
    removeCard,
    setDefault,
    updateCardDocument,
  };
}
