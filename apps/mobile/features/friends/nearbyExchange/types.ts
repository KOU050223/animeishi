import type {
  DirectionVector,
  NearbyExchangeModuleEvents,
  NearbyExchangeStartOptions,
} from "@mobile/modules/nearby-exchange/src";

export type { DirectionVector, NearbyExchangeModuleEvents };

export type NearbyExchange = {
  platformAvailable: boolean;
  isSupported: () => boolean;
  start: (options: NearbyExchangeStartOptions) => void;
  stop: () => void;
  sendPayload: (peerId: string, payload: string) => void;
  addListener: <E extends keyof NearbyExchangeModuleEvents>(
    event: E,
    listener: NearbyExchangeModuleEvents[E],
  ) => { remove: () => void };
};
