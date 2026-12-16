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
  const [state, setState] = useState({
    resetKey,
    session: 0,
    trigger: 0,
  });
  if (state.resetKey !== resetKey) {
    setState({
      resetKey,
      session: state.session + 1,
      trigger: 0,
    });
  }
  const previousFeedback = useRef(feedback);
  const watchedSelectionPending = useRef({
    session: 0,
    pending: false,
  });

  useEffect(() => {
    const becameSaved =
      previousFeedback.current !== "saved" && feedback === "saved";
    previousFeedback.current = feedback;
    if (becameSaved) {
      if (
        watchedSelectionPending.current.pending &&
        watchedSelectionPending.current.session === state.session &&
        currentState === "WATCHED"
      ) {
        setState((current) =>
          current.session === state.session
            ? { ...current, trigger: current.trigger + 1 }
            : current,
        );
      }
      watchedSelectionPending.current = {
        session: state.session,
        pending: false,
      };
    } else if (feedback === "error") {
      watchedSelectionPending.current = {
        session: state.session,
        pending: false,
      };
    }
  }, [currentState, feedback, state.session]);

  const complete = useCallback(() => {
    setState((current) =>
      current.trigger === 0 ? current : { ...current, trigger: 0 },
    );
  }, []);

  return {
    trigger: state.trigger,
    complete,
    markStatusSelection: (
      nextState: WatchState | null,
      previousState: WatchState | null,
    ) => {
      watchedSelectionPending.current = {
        session: state.session,
        pending: nextState === "WATCHED" && previousState !== "WATCHED",
      };
    },
  };
}
