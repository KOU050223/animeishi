import { proximityLevel } from "./proximityLevel";

export type NearbyPeer = {
  peerId: string;
  displayName: string;
  uwb: boolean;
  meters: number | null;
};

type NearbySessionStatus = "active" | "unsupported" | "denied";

type NearbyExchange =
  | { kind: "idle" }
  | {
      kind: "swapping";
      attempt: number;
      peerId: string;
      displayName: string;
      sent: boolean;
      received: string | null;
    };

export type NearbyTapRequest =
  | { kind: "none" }
  | { kind: "outgoing"; peerId: string }
  | { kind: "incoming"; peerId: string };

export type NearbyTapOutcome = {
  id: number;
  kind: "declined" | "expired";
  displayName: string;
};

export type NearbySessionState = {
  status: NearbySessionStatus;
  selfUwb: boolean;
  peers: Record<string, NearbyPeer>;
  exchange: NearbyExchange;
  request: NearbyTapRequest;
  lastOutcome: NearbyTapOutcome | null;
  exchangedPeerIds: string[];
  heldPeerIds: string[];
  nextAttempt: number;
  pendingData: Record<string, string>;
};

export type NearbySessionEvent =
  | { type: "capability"; uwb: boolean }
  | { type: "peerFound"; peerId: string; displayName: string; uwb: boolean }
  | { type: "peerLost"; peerId: string }
  | { type: "distance"; peerId: string; meters: number | null }
  | { type: "data"; peerId: string; url: string }
  | { type: "error"; code: string }
  | { type: "sent" }
  | { type: "timeout"; attempt: number }
  | { type: "finish"; exchanged: boolean }
  | { type: "stopped" }
  | { type: "retry" }
  | { type: "requestSent"; peerId: string }
  | { type: "requestCanceled" }
  | { type: "requestExpired"; peerId: string }
  | { type: "respond"; accept: boolean }
  | { type: "requestReceived"; peerId: string }
  | { type: "acceptReceived"; peerId: string }
  | { type: "declineReceived"; peerId: string }
  | { type: "cancelReceived"; peerId: string };

export const initialNearbySessionState: NearbySessionState = {
  status: "active",
  selfUwb: false,
  peers: {},
  exchange: { kind: "idle" },
  request: { kind: "none" },
  lastOutcome: null,
  exchangedPeerIds: [],
  heldPeerIds: [],
  nextAttempt: 1,
  pendingData: {},
};

const REPLY_MAX_METERS = 0.2;

const DENIED_ERROR_CODES = new Set([
  "local_network_denied",
  "ni_permission_denied",
]);

function usesTouch(state: NearbySessionState, peer: NearbyPeer): boolean {
  return state.selfUwb && peer.uwb;
}

function withoutPending(
  pendingData: Record<string, string>,
  peerId?: string,
): Record<string, string> {
  if (peerId == null) return {};
  if (!(peerId in pendingData)) return pendingData;
  const { [peerId]: _dropped, ...rest } = pendingData;
  return rest;
}

function startSwap(
  state: NearbySessionState,
  peerId: string,
  received: string | null,
): NearbySessionState {
  return {
    ...state,
    pendingData: withoutPending(state.pendingData, peerId),
    request: { kind: "none" },
    nextAttempt: state.nextAttempt + 1,
    exchange: {
      kind: "swapping",
      attempt: state.nextAttempt,
      peerId,
      displayName: state.peers[peerId]?.displayName ?? "",
      sent: false,
      received,
    },
  };
}

function canStartWith(state: NearbySessionState, peerId: string): boolean {
  const peer = state.peers[peerId];
  return (
    state.exchange.kind === "idle" &&
    peer != null &&
    !state.exchangedPeerIds.includes(peerId) &&
    !(usesTouch(state, peer) && state.heldPeerIds.includes(peerId))
  );
}

function withOutcome(
  state: NearbySessionState,
  kind: NearbyTapOutcome["kind"],
  peerId: string,
): NearbySessionState {
  return {
    ...state,
    request: { kind: "none" },
    lastOutcome: {
      id: (state.lastOutcome?.id ?? 0) + 1,
      kind,
      displayName: state.peers[peerId]?.displayName ?? "",
    },
  };
}

function requestPeerId(request: NearbyTapRequest): string | null {
  return request.kind === "none" ? null : request.peerId;
}

type NearbyTapEvent = Extract<
  NearbySessionEvent,
  {
    type:
      | "requestSent"
      | "requestCanceled"
      | "requestExpired"
      | "respond"
      | "requestReceived"
      | "acceptReceived"
      | "declineReceived"
      | "cancelReceived";
  }
>;

function reduceTap(
  state: NearbySessionState,
  event: NearbyTapEvent,
): NearbySessionState {
  const request = state.request;
  switch (event.type) {
    case "requestSent":
      return request.kind === "none" && canStartWith(state, event.peerId)
        ? { ...state, request: { kind: "outgoing", peerId: event.peerId } }
        : state;
    case "requestCanceled":
      return request.kind === "outgoing"
        ? { ...state, request: { kind: "none" } }
        : state;
    case "requestExpired":
      return request.kind === "outgoing" && request.peerId === event.peerId
        ? withOutcome(state, "expired", event.peerId)
        : state;
    case "respond":
      if (request.kind !== "incoming") return state;
      return event.accept && canStartWith(state, request.peerId)
        ? startSwap(state, request.peerId, null)
        : { ...state, request: { kind: "none" } };
    case "requestReceived":
      if (!canStartWith(state, event.peerId)) return state;
      if (request.kind === "outgoing" && request.peerId === event.peerId) {
        return startSwap(state, event.peerId, null);
      }
      return request.kind === "none"
        ? { ...state, request: { kind: "incoming", peerId: event.peerId } }
        : state;
    case "acceptReceived":
      return request.kind === "outgoing" &&
        request.peerId === event.peerId &&
        canStartWith(state, event.peerId)
        ? startSwap(state, event.peerId, null)
        : state;
    case "declineReceived":
      return request.kind === "outgoing" && request.peerId === event.peerId
        ? withOutcome(state, "declined", event.peerId)
        : state;
    case "cancelReceived":
      return request.kind === "incoming" && request.peerId === event.peerId
        ? { ...state, request: { kind: "none" } }
        : state;
  }
}

export function nearbySessionReducer(
  state: NearbySessionState,
  event: NearbySessionEvent,
): NearbySessionState {
  switch (event.type) {
    case "capability":
      return { ...state, selfUwb: event.uwb };
    case "error":
      return DENIED_ERROR_CODES.has(event.code)
        ? { ...state, status: "denied" }
        : event.code === "unsupported_platform"
          ? { ...state, status: "unsupported" }
          : state;
    case "peerFound":
      return {
        ...state,
        peers: {
          ...state.peers,
          [event.peerId]: {
            peerId: event.peerId,
            displayName: event.displayName,
            uwb: event.uwb,
            meters: state.peers[event.peerId]?.meters ?? null,
          },
        },
      };
    case "peerLost": {
      const { [event.peerId]: _lost, ...peers } = state.peers;
      const exchange = state.exchange;
      const aborted =
        exchange.kind === "swapping" &&
        exchange.peerId === event.peerId &&
        exchange.received == null;
      return {
        ...state,
        peers,
        pendingData: withoutPending(state.pendingData, event.peerId),
        exchange: aborted ? { kind: "idle" } : exchange,
        request:
          requestPeerId(state.request) === event.peerId
            ? { kind: "none" }
            : state.request,
      };
    }
    case "distance": {
      const peer = state.peers[event.peerId];
      if (!peer) return state;
      const level = proximityLevel(event.meters);
      const touching = level === "touch";
      const held = state.heldPeerIds.includes(event.peerId);
      const pendingUrl = state.pendingData[event.peerId];
      const next = {
        ...state,
        pendingData:
          level === "far" && event.meters != null
            ? withoutPending(state.pendingData, event.peerId)
            : state.pendingData,
        peers: {
          ...state.peers,
          [event.peerId]: { ...peer, meters: event.meters },
        },
        heldPeerIds:
          held && event.meters != null && !touching
            ? state.heldPeerIds.filter((id) => id !== event.peerId)
            : state.heldPeerIds,
      };
      const canStart =
        usesTouch(state, peer) &&
        state.request.kind === "none" &&
        canStartWith(state, event.peerId);
      if (
        canStart &&
        pendingUrl != null &&
        event.meters != null &&
        event.meters <= REPLY_MAX_METERS
      ) {
        return startSwap(next, event.peerId, pendingUrl);
      }
      if (canStart && touching) {
        return startSwap(next, event.peerId, null);
      }
      return next;
    }
    case "data": {
      const exchange = state.exchange;
      if (exchange.kind === "swapping") {
        if (exchange.peerId !== event.peerId || exchange.received != null) {
          return state;
        }
        return { ...state, exchange: { ...exchange, received: event.url } };
      }
      const peer = state.peers[event.peerId];
      if (
        !peer ||
        !usesTouch(state, peer) ||
        state.request.kind !== "none" ||
        !canStartWith(state, event.peerId)
      ) {
        return state;
      }
      if (peer.meters == null || peer.meters > REPLY_MAX_METERS) {
        return {
          ...state,
          pendingData: { ...state.pendingData, [event.peerId]: event.url },
        };
      }
      return startSwap(state, event.peerId, event.url);
    }
    case "stopped": {
      const keep =
        state.exchange.kind === "swapping" && state.exchange.received != null;
      return {
        ...state,
        peers: {},
        pendingData: withoutPending(state.pendingData),
        request: { kind: "none" },
        exchange: keep ? state.exchange : { kind: "idle" },
      };
    }
    case "retry":
      return state.status === "denied"
        ? { ...state, status: "active", peers: {} }
        : state;
    case "timeout": {
      const exchange = state.exchange;
      if (
        exchange.kind !== "swapping" ||
        exchange.attempt !== event.attempt ||
        exchange.received != null
      ) {
        return state;
      }
      return {
        ...state,
        exchange: { kind: "idle" },
        heldPeerIds: [...state.heldPeerIds, exchange.peerId],
      };
    }
    case "sent":
      return state.exchange.kind === "swapping"
        ? { ...state, exchange: { ...state.exchange, sent: true } }
        : state;
    case "finish": {
      const exchange = state.exchange;
      if (exchange.kind !== "swapping") return state;
      return {
        ...state,
        exchange: { kind: "idle" },
        exchangedPeerIds: event.exchanged
          ? [...state.exchangedPeerIds, exchange.peerId]
          : state.exchangedPeerIds,
        heldPeerIds: event.exchanged
          ? state.heldPeerIds
          : [...state.heldPeerIds, exchange.peerId],
      };
    }
    case "requestSent":
    case "requestCanceled":
    case "requestExpired":
    case "respond":
    case "requestReceived":
    case "acceptReceived":
    case "declineReceived":
    case "cancelReceived":
      return reduceTap(state, event);
  }
}

function availablePeers(state: NearbySessionState): NearbyPeer[] {
  const exchanged = new Set(state.exchangedPeerIds);
  return Object.values(state.peers).filter(
    (peer) => !exchanged.has(peer.peerId),
  );
}

export function selectTargetPeer(state: NearbySessionState): NearbyPeer | null {
  const candidates = availablePeers(state).filter((peer) =>
    usesTouch(state, peer),
  );
  if (candidates.length === 0) return null;
  const measured = candidates
    .filter((peer) => peer.meters != null)
    .sort((a, b) => (a.meters ?? 0) - (b.meters ?? 0));
  return measured[0] ?? candidates[0] ?? null;
}

export function selectTapPeers(state: NearbySessionState): NearbyPeer[] {
  return availablePeers(state).filter((peer) => !usesTouch(state, peer));
}

export function approachProgress(meters: number | null): number {
  if (meters == null) return 0;
  const clamped = Math.max(meters, 0.1);
  return Math.max(0, Math.min(1, Math.log10(1 / clamped)));
}
