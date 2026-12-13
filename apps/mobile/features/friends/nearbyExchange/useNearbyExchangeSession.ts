import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { AppState } from "react-native";
import { haptics } from "@mobile/lib/haptics";
import {
  initialNearbySessionState,
  nearbySessionReducer,
  type NearbySessionEvent,
  type NearbySessionState,
} from "./exchangeSession";
import {
  decodeNearbyMessage,
  encodeNearbyMessage,
  type NearbyMessage,
} from "./messages";
import { nearbyExchange } from "./nearbyExchange";
import {
  createProximityHaptics,
  type ProximityHaptics,
} from "./proximityLevel";

const SWAP_RECEIVE_TIMEOUT_MS = 6000;
export const TAP_REQUEST_TIMEOUT_MS = 30_000;

export type NearbyExchangeSession = {
  state: NearbySessionState;
  finish: (exchanged: boolean) => void;
  failureCount: number;
  requestExchange: (peerId: string) => void;
  cancelRequest: () => void;
  respond: (accept: boolean) => void;
};

function send(peerId: string, message: NearbyMessage) {
  nearbyExchange.sendPayload(peerId, encodeNearbyMessage(message));
}

function messageEvent(
  peerId: string,
  message: NearbyMessage,
): NearbySessionEvent {
  switch (message.kind) {
    case "data":
      return { type: "data", peerId, url: message.url };
    case "request":
      return { type: "requestReceived", peerId };
    case "accept":
      return { type: "acceptReceived", peerId };
    case "decline":
      return { type: "declineReceived", peerId };
    case "cancel":
      return { type: "cancelReceived", peerId };
  }
}

export function useNearbyExchangeSession({
  enabled,
  displayName,
  myPayload,
}: {
  enabled: boolean;
  displayName: string;
  myPayload: string | null;
}): NearbyExchangeSession {
  const [state, dispatch] = useReducer(
    nearbySessionReducer,
    initialNearbySessionState,
    (initial) => ({ ...initial, selfUwb: nearbyExchange.isSupported() }),
  );
  const hapticsByPeer = useRef(new Map<string, ProximityHaptics>());
  const unsupported = state.status === "unsupported";
  const denied = state.status === "denied";
  useEffect(() => {
    if (!denied) return;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") dispatch({ type: "retry" });
    });
    return () => subscription.remove();
  }, [denied]);

  useEffect(() => {
    if (!enabled || unsupported || denied) return;
    const decider = hapticsByPeer.current;
    const subscriptions = [
      nearbyExchange.addListener("onCapability", ({ uwb }) =>
        dispatch({ type: "capability", uwb }),
      ),
      nearbyExchange.addListener("onError", ({ code }) =>
        dispatch({ type: "error", code }),
      ),
      nearbyExchange.addListener(
        "onPeerFound",
        ({ peerId, displayName: peerName, uwb }) =>
          dispatch({
            type: "peerFound",
            peerId,
            displayName: peerName,
            uwb: uwb ?? false,
          }),
      ),
      nearbyExchange.addListener("onPeerLost", ({ peerId }) => {
        decider.delete(peerId);
        dispatch({ type: "peerLost", peerId });
      }),
      nearbyExchange.addListener("onDistance", ({ peerId, meters }) => {
        const peerHaptics = decider.get(peerId) ?? createProximityHaptics();
        decider.set(peerId, peerHaptics);
        switch (peerHaptics.next(meters, Date.now())) {
          case "light":
            haptics.impactLight();
            break;
          case "medium":
            haptics.impactMedium();
            break;
          case "strong":
            haptics.impactHeavy();
            break;
          case "none":
            break;
        }
        dispatch({ type: "distance", peerId, meters });
      }),
      nearbyExchange.addListener("onPayload", ({ peerId, payload }) => {
        const message = decodeNearbyMessage(payload);
        if (!message) return;
        if (message.kind === "request") haptics.impactMedium();
        if (message.kind === "accept") haptics.impactHeavy();
        dispatch(messageEvent(peerId, message));
      }),
    ];
    nearbyExchange.start({ displayName });
    return () => {
      subscriptions.forEach((s) => s.remove());
      decider.clear();
      nearbyExchange.stop();
      dispatch({ type: "stopped" });
    };
  }, [enabled, unsupported, denied, displayName]);

  const exchange = state.exchange;
  const pendingSendPeerId =
    exchange.kind === "swapping" && !exchange.sent ? exchange.peerId : null;
  useEffect(() => {
    if (pendingSendPeerId == null || myPayload == null) return;
    send(pendingSendPeerId, { kind: "data", url: myPayload });
    dispatch({ type: "sent" });
  }, [pendingSendPeerId, myPayload]);

  const waitingAttempt =
    exchange.kind === "swapping" && exchange.received == null
      ? exchange.attempt
      : null;
  useEffect(() => {
    if (waitingAttempt == null) return;
    const timer = setTimeout(
      () => dispatch({ type: "timeout", attempt: waitingAttempt }),
      SWAP_RECEIVE_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [waitingAttempt]);

  const outgoingPeerId =
    state.request.kind === "outgoing" ? state.request.peerId : null;
  useEffect(() => {
    if (outgoingPeerId == null) return;
    const timer = setTimeout(() => {
      send(outgoingPeerId, { kind: "cancel" });
      dispatch({ type: "requestExpired", peerId: outgoingPeerId });
    }, TAP_REQUEST_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [outgoingPeerId]);

  const finish = useCallback(
    (exchanged: boolean) => dispatch({ type: "finish", exchanged }),
    [],
  );

  const requestExchange = (peerId: string) => {
    if (state.request.kind !== "none" || state.exchange.kind !== "idle") {
      return;
    }
    haptics.selection();
    send(peerId, { kind: "request" });
    dispatch({ type: "requestSent", peerId });
  };

  const cancelRequest = () => {
    if (outgoingPeerId == null) return;
    send(outgoingPeerId, { kind: "cancel" });
    dispatch({ type: "requestCanceled" });
  };

  const incomingPeerId =
    state.request.kind === "incoming" ? state.request.peerId : null;
  const respond = (accept: boolean) => {
    if (incomingPeerId == null) return;
    send(incomingPeerId, { kind: accept ? "accept" : "decline" });
    if (accept) haptics.impactHeavy();
    dispatch({ type: "respond", accept });
  };

  const [failureCount, setFailureCount] = useState(0);
  const [prevWaitingAttempt, setPrevWaitingAttempt] = useState(waitingAttempt);
  if (prevWaitingAttempt !== waitingAttempt) {
    setPrevWaitingAttempt(waitingAttempt);
    if (prevWaitingAttempt != null && exchange.kind === "idle") {
      setFailureCount((n) => n + 1);
    }
  }

  return {
    state,
    finish,
    failureCount,
    requestExchange,
    cancelRequest,
    respond,
  };
}
