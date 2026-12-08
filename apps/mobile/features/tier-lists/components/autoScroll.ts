import { useCallback, useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { DropZoneRegistry } from "./dropZones";

export const AUTO_SCROLL_EDGE_PX = 56;
const AUTO_SCROLL_MAX_STEP_PX = 12;
const AUTO_SCROLL_TICK_MS = 16;

export type AutoScrollDirection = -1 | 0 | 1;

export type ViewportRect = { y: number; height: number };

export function autoScrollDirection(
  fingerY: number,
  viewport: ViewportRect,
): AutoScrollDirection {
  if (fingerY < viewport.y + AUTO_SCROLL_EDGE_PX) return -1;
  if (fingerY > viewport.y + viewport.height - AUTO_SCROLL_EDGE_PX) return 1;
  return 0;
}

export function nextScrollOffset(
  current: number,
  direction: AutoScrollDirection,
  fingerY: number,
  viewport: ViewportRect,
  maxOffset: number,
): number {
  if (direction === 0) return current;
  const edgeDistance =
    direction > 0
      ? viewport.y + viewport.height - fingerY
      : fingerY - viewport.y;
  const ratio = Math.min(
    1,
    Math.max(0, 1 - edgeDistance / AUTO_SCROLL_EDGE_PX),
  );
  const step = Math.max(1, AUTO_SCROLL_MAX_STEP_PX * ratio);
  return Math.min(
    Math.max(0, current + direction * step),
    Math.max(0, maxOffset),
  );
}

type ScrollableView = {
  scrollTo: (options: { y: number; animated?: boolean }) => void;
};

type MeasurableView = {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
};

export type UseEdgeAutoScrollOptions = {
  scrollRef: RefObject<ScrollableView | null>;
  viewportRef: RefObject<MeasurableView | null>;
  registry: DropZoneRegistry;
  scrollCompensation: {
    value: number;
    set: (value: number | ((value: number) => number)) => void;
  };
  onScrolled?: (fingerX: number, fingerY: number) => void;
};

export type EdgeAutoScroll = {
  onDragStart: () => void;
  onDragMove: (x: number, y: number) => void;
  onDragEnd: () => void;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onContentSizeChange: (width: number, height: number) => void;
  measureViewport: () => void;
};

export function useEdgeAutoScroll({
  scrollRef,
  viewportRef,
  registry,
  scrollCompensation,
  onScrolled,
}: UseEdgeAutoScrollOptions): EdgeAutoScroll {
  const scrollYRef = useRef(0);
  const contentHeightRef = useRef(0);
  const viewportRectRef = useRef<ViewportRect | null>(null);
  const directionRef = useRef<AutoScrollDirection>(0);
  const fingerRef = useRef<{ x: number; y: number } | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onScrolledRef = useRef(onScrolled);
  useEffect(() => {
    onScrolledRef.current = onScrolled;
  });

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const measureViewport = useCallback(() => {
    viewportRef.current?.measureInWindow((_x, y, _width, height) => {
      viewportRectRef.current = { y, height };
    });
  }, [viewportRef]);

  const tick = useCallback(() => {
    const direction = directionRef.current;
    const finger = fingerRef.current;
    const viewport = viewportRectRef.current;
    if (direction === 0 || !finger || !viewport) return;
    const maxOffset = Math.max(0, contentHeightRef.current - viewport.height);
    const prev = scrollYRef.current;
    const next = nextScrollOffset(
      prev,
      direction,
      finger.y,
      viewport,
      maxOffset,
    );
    if (next === prev) return;
    scrollRef.current?.scrollTo({ y: next, animated: false });
    scrollYRef.current = next;
    const delta = next - prev;
    registry.shiftAll(-delta);
    scrollCompensation.set(scrollCompensation.value + delta);
    onScrolledRef.current?.(finger.x, finger.y);
  }, [registry, scrollRef, scrollCompensation]);

  const onDragStart = useCallback(() => {
    // フリック直後に掴むと慣性減速が残ったままドラッグへ入り、tick を通らない
    // コンテンツ移動でずらした矩形・カード補正が実態とずれ続ける。
    // 現在位置へ即時スクロールして慣性を打ち切る。
    scrollRef.current?.scrollTo({ y: scrollYRef.current, animated: false });
    measureViewport();
    scrollCompensation.set(0);
    directionRef.current = 0;
    fingerRef.current = null;
    if (timerRef.current === null) {
      timerRef.current = setInterval(tick, AUTO_SCROLL_TICK_MS);
    }
  }, [measureViewport, scrollCompensation, scrollRef, tick]);

  const onDragMove = useCallback((x: number, y: number) => {
    fingerRef.current = { x, y };
    const viewport = viewportRectRef.current;
    directionRef.current = viewport ? autoScrollDirection(y, viewport) : 0;
  }, []);

  const onDragEnd = useCallback(() => {
    directionRef.current = 0;
    fingerRef.current = null;
    stopTimer();
    scrollCompensation.set(0);
  }, [scrollCompensation, stopTimer]);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollYRef.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );

  const onContentSizeChange = useCallback((_width: number, height: number) => {
    contentHeightRef.current = height;
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  return useMemo(
    () => ({
      onDragStart,
      onDragMove,
      onDragEnd,
      onScroll,
      onContentSizeChange,
      measureViewport,
    }),
    [
      onDragStart,
      onDragMove,
      onDragEnd,
      onScroll,
      onContentSizeChange,
      measureViewport,
    ],
  );
}
