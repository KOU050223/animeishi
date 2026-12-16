import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveFeedbackState } from "@mobile/features/watch-history/useWorkStatus";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";

export function useWatchedStampTrigger({
  currentState,
  feedback,
  resetKey,
}: {
  currentState: WatchState | null;
  feedback: SaveFeedbackState | null;
  resetKey?: number | null;
}) {
  const [trigger, setTrigger] = useState(0);
  const previousFeedback = useRef(feedback);
  const previousResetKey = useRef(resetKey);
  const watchedSelectionPending = useRef(false);

  useEffect(() => {
    if (previousResetKey.current === resetKey) return;
    previousResetKey.current = resetKey;
    watchedSelectionPending.current = false;
    setTrigger(0);
  }, [resetKey]);

  useEffect(() => {
    const becameSaved =
      previousFeedback.current !== "saved" && feedback === "saved";
    previousFeedback.current = feedback;
    if (becameSaved) {
      if (watchedSelectionPending.current && currentState === "WATCHED") {
        setTrigger((value) => value + 1);
      }
      watchedSelectionPending.current = false;
    } else if (feedback === "error") {
      watchedSelectionPending.current = false;
    }
  }, [currentState, feedback]);

  const complete = useCallback(() => setTrigger(0), []);
  return {
    trigger,
    complete,
    markStatusSelection: (
      state: WatchState | null,
      previousState: WatchState | null,
    ) => {
      watchedSelectionPending.current =
        state === "WATCHED" && previousState !== "WATCHED";
    },
  };
}
