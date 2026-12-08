import type { ReactNode } from "react";
import type { MeishiDocument, MeishiRenderContext } from "../types";

export type UseMeishiPrintExport = (input: {
  document: MeishiDocument | null | undefined;
  context: MeishiRenderContext;
}) => {
  exportPrintImages: () => Promise<void>;
  isExporting: boolean;
  snapshotElement: ReactNode;
};
