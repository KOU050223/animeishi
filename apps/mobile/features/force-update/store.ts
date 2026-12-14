import { create } from "zustand";

type ForceUpdateStore = {
  /** true のあいだ更新画面を出し、他の起動時ポップアップ（お知らせ等）は出さない */
  required: boolean;
  setRequired: (required: boolean) => void;
};

export const useForceUpdateStore = create<ForceUpdateStore>((set) => ({
  required: false,
  setRequired: (required) => set({ required }),
}));

export const useForceUpdateRequired = (): boolean =>
  useForceUpdateStore((s) => s.required);
