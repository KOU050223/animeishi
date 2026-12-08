import { create } from "zustand";
import type { DanimeExtractedLists } from "@animeishi/danime-core";

type DanimeImportStore = {
  lists: DanimeExtractedLists | null;
  setLists: (lists: DanimeExtractedLists | null) => void;
};

export const useDanimeImportStore = create<DanimeImportStore>((set) => ({
  lists: null,
  setLists: (lists) => set({ lists }),
}));
