import type { AnnictTokenStorage } from "./types";

const LEGACY_ANNICT_TOKEN_KEY = "annict_token";

export const annictTokenStorage: AnnictTokenStorage = {
  get: async () => null,
  set: async () => {},
  remove: async () => {
    try {
      globalThis.localStorage?.removeItem(LEGACY_ANNICT_TOKEN_KEY);
    } catch {}
  },
};
