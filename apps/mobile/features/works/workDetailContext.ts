import { createContext, useContext } from "react";
import type { WorkDetailSheetTarget } from "@mobile/features/works/components/AnimeWorkDetailSheet";

export type WorkDetailTarget = Pick<
  WorkDetailSheetTarget,
  "annictWorkId" | "title"
> & {
  [K in Exclude<keyof WorkDetailSheetTarget, "annictWorkId" | "title">]?:
    | WorkDetailSheetTarget[K]
    | undefined;
};

export const WorkDetailContext = createContext<
  (work: WorkDetailTarget) => void
>(() => {});

export function useOpenWorkDetail() {
  return useContext(WorkDetailContext);
}
