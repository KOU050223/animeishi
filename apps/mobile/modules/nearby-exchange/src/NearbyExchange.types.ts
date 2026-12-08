export type NearbyExchangeStartOptions = {
  displayName: string;
};

type PeerFoundPayload = {
  peerId: string;
  displayName: string;
  uwb?: boolean;
};

type PeerLostPayload = {
  peerId: string;
};

export type DirectionVector = {
  x: number;
  y: number;
  z: number;
};

type DistancePayload = {
  peerId: string;
  meters: number | null;
  direction?: DirectionVector;
};

export type NearbyExchangeSendOptions = {
  peerId: string;
  payload: string;
};

type PayloadPayload = {
  peerId: string;
  payload: string;
};

type ErrorCode =
  | "listener_failed"
  | "browser_failed"
  | "connection_failed"
  | "ni_token_invalid"
  | "ni_invalidated"
  | "unsupported_platform"
  | "local_network_denied"
  | "ni_permission_denied";

type ErrorPayload = {
  code: ErrorCode | (string & {});
  message: string;
};

type CapabilityPayload = {
  uwb: boolean;
};

export type NearbyExchangeModuleEvents = {
  onPeerFound: (payload: PeerFoundPayload) => void;
  onPeerLost: (payload: PeerLostPayload) => void;
  onDistance: (payload: DistancePayload) => void;
  onError: (payload: ErrorPayload) => void;
  onCapability: (payload: CapabilityPayload) => void;
  onPayload: (payload: PayloadPayload) => void;
};
