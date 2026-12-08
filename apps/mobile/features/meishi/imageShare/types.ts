import type { ReactNode } from "react";
import type { MeishiDocument, MeishiRenderContext } from "../types";

export type UseMeishiImageShare = (input: {
  document: MeishiDocument | null | undefined;
  context: MeishiRenderContext;
}) => {
  shareImage: () => Promise<void>;
  isSharing: boolean;
  snapshotElement: ReactNode;
};
