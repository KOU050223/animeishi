import type { AnnictTokenStorage } from "./types";

// Web のトークンは API 側（D1）に暗号化して保存するため、端末には持たない。
export const annictTokenStorage: AnnictTokenStorage = {
  get: async () => null,
  set: async () => {},
  remove: async () => {},
};
