import { useCallback, useMemo, useRef } from "react";

type Rect = { x: number; y: number; width: number; height: number };

export type DropZoneRegistry = {
  register: (key: string | null, rect: Rect) => void;
  hitTest: (x: number, y: number) => string | null | undefined;
  registerCard: (itemId: number, rect: Rect) => void;
  hitTestCard: (
    x: number,
    y: number,
    excludeItemId?: number,
  ) => { itemId: number; rect: Rect } | undefined;
  registerCardMeasurer: (itemId: number, measure: () => void) => () => void;
  registerMeasurer: (key: string | null, measure: () => void) => () => void;
  remeasureAll: () => void;
  shiftAll: (dy: number) => void;
  epoch: () => number;
};

export function useDropZoneRegistry(): DropZoneRegistry {
  const zonesRef = useRef(new Map<string | null, Rect>());
  const measurersRef = useRef(new Map<string | null, () => void>());
  const cardRectsRef = useRef(new Map<number, Rect>());
  const cardMeasurersRef = useRef(new Map<number, () => void>());
  const epochRef = useRef(0);

  const register = useCallback((key: string | null, rect: Rect) => {
    zonesRef.current.set(key, rect);
  }, []);

  const registerCard = useCallback((itemId: number, rect: Rect) => {
    cardRectsRef.current.set(itemId, rect);
  }, []);

  const registerCardMeasurer = useCallback(
    (itemId: number, measure: () => void) => {
      cardMeasurersRef.current.set(itemId, measure);
      return () => {
        if (cardMeasurersRef.current.get(itemId) === measure) {
          cardMeasurersRef.current.delete(itemId);
          cardRectsRef.current.delete(itemId);
        }
      };
    },
    [],
  );

  const registerMeasurer = useCallback(
    (key: string | null, measure: () => void) => {
      measurersRef.current.set(key, measure);
      return () => {
        if (measurersRef.current.get(key) === measure) {
          measurersRef.current.delete(key);
          zonesRef.current.delete(key);
        }
      };
    },
    [],
  );

  const remeasureAll = useCallback(() => {
    for (const measure of measurersRef.current.values()) measure();
    for (const measure of cardMeasurersRef.current.values()) measure();
  }, []);

  const shiftAll = useCallback((dy: number) => {
    epochRef.current += 1;
    for (const [key, rect] of zonesRef.current) {
      zonesRef.current.set(key, { ...rect, y: rect.y + dy });
    }
    for (const [id, rect] of cardRectsRef.current) {
      cardRectsRef.current.set(id, { ...rect, y: rect.y + dy });
    }
  }, []);

  const epoch = useCallback(() => epochRef.current, []);

  const hitTest = useCallback((x: number, y: number) => {
    for (const [key, rect] of zonesRef.current) {
      if (
        x >= rect.x &&
        x <= rect.x + rect.width &&
        y >= rect.y &&
        y <= rect.y + rect.height
      ) {
        return key;
      }
    }
    return undefined;
  }, []);

  const hitTestCard = useCallback(
    (x: number, y: number, excludeItemId?: number) => {
      for (const [itemId, rect] of cardRectsRef.current) {
        if (itemId === excludeItemId) continue;
        if (
          x >= rect.x &&
          x <= rect.x + rect.width &&
          y >= rect.y &&
          y <= rect.y + rect.height
        ) {
          return { itemId, rect };
        }
      }
      return undefined;
    },
    [],
  );

  return useMemo(
    () => ({
      register,
      hitTest,
      registerCard,
      hitTestCard,
      registerCardMeasurer,
      registerMeasurer,
      remeasureAll,
      shiftAll,
      epoch,
    }),
    [
      register,
      hitTest,
      registerCard,
      hitTestCard,
      registerCardMeasurer,
      registerMeasurer,
      remeasureAll,
      shiftAll,
      epoch,
    ],
  );
}
