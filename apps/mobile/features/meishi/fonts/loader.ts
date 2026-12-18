import type { MeishiFontPlatformLoader } from "./types";

const fail = (): never => {
  throw new Error("meishiFonts: プラットフォーム実装が解決されていません");
};

export const meishiFontLoader: MeishiFontPlatformLoader = {
  isLoaded: fail,
  isLoading: fail,
  load: fail,
  resolveStyle: fail,
  prefetchPickerFonts: fail,
  prepareDocumentFontsForExport: fail,
  subscribe: fail,
  getSnapshot: fail,
  resetForTest: fail,
};
