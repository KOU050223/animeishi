import * as native from "@mobile/modules/nearby-exchange/src";

import type { NearbyExchange } from "./types";

export const nearbyExchange: NearbyExchange = {
  platformAvailable: native.isModuleAvailable(),
  isSupported: () => native.isSupported(),
  start: (options) => native.start(options),
  stop: () => native.stop(),
  sendPayload: (peerId, payload) => native.sendPayload(peerId, payload),
  addListener: (event, listener) => native.addListener(event, listener),
};
