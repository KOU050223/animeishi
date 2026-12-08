import type { NearbyExchange, NearbyExchangeModuleEvents } from "./types";

const listeners = new Set<{
  event: keyof NearbyExchangeModuleEvents;
  listener: (payload: unknown) => void;
}>();

function emit<E extends keyof NearbyExchangeModuleEvents>(
  event: E,
  payload: Parameters<NearbyExchangeModuleEvents[E]>[0],
) {
  setTimeout(() => {
    listeners.forEach((entry) => {
      if (entry.event === event) entry.listener(payload);
    });
  }, 0);
}

export const nearbyExchange: NearbyExchange = {
  platformAvailable: false,
  isSupported: () => false,
  start: () => {
    emit("onCapability", { uwb: false });
    emit("onError", { code: "unsupported_platform", message: "" });
  },
  stop: () => {},
  sendPayload: () => {},
  addListener: (event, listener) => {
    const entry = {
      event,
      listener: listener as (payload: unknown) => void,
    };
    listeners.add(entry);
    return {
      remove: () => {
        listeners.delete(entry);
      },
    };
  },
};
