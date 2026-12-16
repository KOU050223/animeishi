import { useEffect, useRef, useState } from "react";
import type { SaveFeedbackState } from "@mobile/features/watch-history/useWorkStatus";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";

export function useWatchedStampTrigger({
  currentState,
  feedback,
}: {
  currentState: WatchState | null;
  feedback: SaveFeedbackState | null;
}) {
  const [trigger, setTrigger] = useState(0);
  const previousFeedback = useRef(feedback);
  const watchedSelectionPending = useRef(false);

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

  return {
    trigger,
    markStatusSelection: (state: WatchState | null) => {
      watchedSelectionPending.current = state === "WATCHED";
    },
  };
}
