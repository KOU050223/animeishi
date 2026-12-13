import { useCallback, useEffect, useRef, useState } from "react";
import { addCard, defaultCard, findCard, updateCardDocument } from "./library";
import { loadMeishiLibrary, updateMeishiLibrary } from "./storage";
import {
  emptyHistory,
  commit as commitHistory,
  redo as redoHistory,
  undo as undoHistory,
} from "./history";
import type { History } from "./history";
import type {
  MeishiDocument,
  MeishiElement,
  MeishiElementPatch,
} from "./types";
import { trackEvent } from "@mobile/lib/events";

const INITIAL_HISTORY = emptyHistory();

export type UseMeishiDocument = ReturnType<typeof useMeishiDocument>;

export type UseMeishiDocumentOptions = {
  cardId?: string;
  fresh?: boolean;
};

function pickCard(
  library: Awaited<ReturnType<typeof loadMeishiLibrary>>,
  { cardId, fresh }: { cardId: string | undefined; fresh: boolean },
) {
  if (fresh || !library) return null;
  return cardId ? findCard(library, cardId) : defaultCard(library);
}

export function useMeishiDocument(options: UseMeishiDocumentOptions = {}) {
  const { cardId, fresh = false } = options;
  const [doc, setDoc] = useState<MeishiDocument | null>(null);
  const docRef = useRef<MeishiDocument | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [boundCardId, setBoundCardId] = useState<string | null>(null);
  const historyRef = useRef<History>(INITIAL_HISTORY);
  const [historyFlags, setHistoryFlags] = useState({
    canUndo: false,
    canRedo: false,
  });

  const pendingHistorySnapshotRef = useRef<MeishiDocument | null>(null);

  const bumpHistoryVersion = useCallback(
    () =>
      setHistoryFlags({
        canUndo: historyRef.current.past.length > 0,
        canRedo: historyRef.current.future.length > 0,
      }),
    [],
  );

  // 描画用の state と、コールバックが同期的に読む ref を必ず一緒に更新する。
  const replaceDoc = useCallback((next: MeishiDocument | null) => {
    docRef.current = next;
    setDoc(next);
  }, []);

  const applyLoadedCard = useCallback(
    (card: ReturnType<typeof pickCard>) => {
      replaceDoc(card?.document ?? null);
      setBoundCardId(card?.id ?? null);
      setLoaded(true);
      historyRef.current = emptyHistory();
      pendingHistorySnapshotRef.current = null;
      bumpHistoryVersion();
    },
    [replaceDoc, bumpHistoryVersion],
  );

  const reloadDocument = async () => {
    applyLoadedCard(pickCard(await loadMeishiLibrary(), { cardId, fresh }));
  };

  useEffect(() => {
    let cancelled = false;
    void loadMeishiLibrary().then((library) => {
      if (!cancelled) applyLoadedCard(pickCard(library, { cardId, fresh }));
    });
    return () => {
      cancelled = true;
    };
  }, [cardId, fresh, applyLoadedCard]);

  const commit = (updater: (prev: MeishiDocument) => MeishiDocument) => {
    const prev = docRef.current;
    if (!prev) return;
    historyRef.current = commitHistory(historyRef.current, prev);
    bumpHistoryVersion();
    replaceDoc(updater(prev));
  };

  const setDocLive = useCallback(
    (updater: (prev: MeishiDocument) => MeishiDocument) => {
      const prev = docRef.current;
      if (!prev) return;
      if (pendingHistorySnapshotRef.current) {
        historyRef.current = commitHistory(
          historyRef.current,
          pendingHistorySnapshotRef.current,
        );
        pendingHistorySnapshotRef.current = null;
        bumpHistoryVersion();
      }
      replaceDoc(updater(prev));
    },
    [bumpHistoryVersion, replaceDoc],
  );

  const beginGesture = useCallback(() => {
    pendingHistorySnapshotRef.current = docRef.current;
  }, []);

  const replaceWithoutHistory = (next: MeishiDocument) => {
    historyRef.current = emptyHistory();
    bumpHistoryVersion();
    replaceDoc(next);
  };

  const undo = () => {
    const prev = docRef.current;
    if (!prev) return;
    const result = undoHistory(historyRef.current, prev);
    if (!result) return;
    historyRef.current = result.history;
    bumpHistoryVersion();
    replaceDoc(result.doc);
  };

  const redo = () => {
    const prev = docRef.current;
    if (!prev) return;
    const result = redoHistory(historyRef.current, prev);
    if (!result) return;
    historyRef.current = result.history;
    bumpHistoryVersion();
    replaceDoc(result.doc);
  };

  const saveDocument = async () => {
    if (!doc) return null;
    const currentDoc = doc;
    const { result } = await updateMeishiLibrary((library) => {
      if (boundCardId && findCard(library, boundCardId)) {
        return {
          library: updateCardDocument(library, boundCardId, currentDoc),
          result: null,
        };
      }
      const added = addCard(library, currentDoc);
      return {
        library: added.library,
        result: { id: added.card.id, isFirst: library.cards.length === 0 },
      };
    });
    const newCardId = result?.id ?? null;
    if (result?.isFirst) trackEvent("meishi_create");
    if (newCardId) setBoundCardId(newCardId);
    return newCardId ?? boundCardId;
  };

  const updateElement = (id: string, patch: MeishiElementPatch) => {
    commit((prev) => ({
      ...prev,
      elements: prev.elements.map((el) =>
        el.id === id ? ({ ...el, ...patch } as MeishiElement) : el,
      ),
    }));
  };

  const setElementTransformLive = useCallback(
    (id: string, transform: MeishiElement["transform"]) => {
      setDocLive((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === id ? { ...el, transform } : el,
        ),
      }));
    },
    [setDocLive],
  );

  const addElement = (element: MeishiElement) => {
    commit((prev) => ({ ...prev, elements: [...prev.elements, element] }));
  };

  const removeElement = (id: string) => {
    commit((prev) => ({
      ...prev,
      elements: prev.elements.filter((el) => el.id !== id),
    }));
  };

  const duplicateElement = (id: string, newId: string) => {
    commit((prev) => {
      const source = prev.elements.find((el) => el.id === id);
      if (!source) return prev;
      const copy: MeishiElement = {
        ...source,
        id: newId,
        transform: {
          ...source.transform,
          x: Math.min(0.95, source.transform.x + 0.03),
          y: Math.min(0.95, source.transform.y + 0.03),
        },
      };
      return { ...prev, elements: [...prev.elements, copy] };
    });
  };

  const bringToFront = (id: string) => {
    commit((prev) => {
      const el = prev.elements.find((e) => e.id === id);
      if (!el) return prev;
      const next = prev.elements.filter((e) => e.id !== id);
      next.push(el);
      return { ...prev, elements: next };
    });
  };

  const sendToBack = (id: string) => {
    commit((prev) => {
      const el = prev.elements.find((e) => e.id === id);
      if (!el) return prev;
      const next = prev.elements.filter((e) => e.id !== id);
      next.unshift(el);
      return { ...prev, elements: next };
    });
  };

  const setBackground = (
    background: MeishiDocument["canvas"]["background"],
  ) => {
    commit((prev) => ({
      ...prev,
      canvas: { ...prev.canvas, background },
    }));
  };

  return {
    doc,
    loaded,
    boundCardId,
    setDocFromTemplate: (next: MeishiDocument) => replaceWithoutHistory(next),
    reloadDocument,
    saveDocument,
    commit,
    beginGesture,
    setElementTransformLive,
    updateElement,
    addElement,
    removeElement,
    duplicateElement,
    bringToFront,
    sendToBack,
    setBackground,
    undo,
    redo,
    canUndo: historyFlags.canUndo,
    canRedo: historyFlags.canRedo,
  };
}
