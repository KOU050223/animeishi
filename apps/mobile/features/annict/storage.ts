import type { AnnictTokenStorage } from "./types";

export const annictTokenStorage: AnnictTokenStorage = {
  get: () => {
    throw new Error(
      "annictTokenStorage: プラットフォーム実装が解決されていません",
    );
  },
  set: () => {
    throw new Error(
      "annictTokenStorage: プラットフォーム実装が解決されていません",
    );
  },
  remove: () => {
    throw new Error(
      "annictTokenStorage: プラットフォーム実装が解決されていません",
    );
  },
};
