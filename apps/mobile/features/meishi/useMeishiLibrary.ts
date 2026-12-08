import { useCallback, useEffect, useState } from "react";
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
  updateMeishiLibrary,
  type MeishiLibraryUpdate,
} from "./storage";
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
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadMeishiLibrary().then((persisted) => {
      if (cancelled) return;
      setLibrary(persisted ?? emptyLibrary());
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const addCard = (document: MeishiDocument): Promise<MeishiCardData> =>
    applyUpdate((lib) => {
      const r = addCardOp(lib, document);
      return { library: r.library, result: r.card };
    });

  const duplicateCard = (id: string): Promise<MeishiCardData | null> =>
    applyUpdate((lib) => {
      const r = duplicateCardOp(lib, id);
      return {
        library: r ? r.library : lib,
        result: r ? r.card : null,
      };
    });

  const removeCard = (id: string) =>
    applyUpdate((lib) => ({
      library: removeCardOp(lib, id),
      result: undefined,
    }));

  const setDefault = (id: string) =>
    applyUpdate((lib) => ({
      library: setDefaultCard(lib, id),
      result: undefined,
    }));

  const updateCardDocument = (id: string, document: MeishiDocument) =>
    applyUpdate((lib) => ({
      library: updateCardDocumentOp(lib, id, document),
      result: undefined,
    }));

  return {
    library,
    loaded,
    cards: library.cards,
    defaultCard: defaultCard(library),
    reload,
    addCard,
    duplicateCard,
    removeCard,
    setDefault,
    updateCardDocument,
  };
}
