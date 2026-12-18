import { captureTierListImageFile } from "@mobile/features/tier-lists/share";
import type { RefObject } from "react";
import type { ViewInstance } from "react-native";

export async function capturePublicSnapshot(
  ref: RefObject<ViewInstance | null>,
  fontEmbedCSS?: string,
): Promise<Blob> {
  return captureTierListImageFile(ref, {
    title: "meishi",
    backgroundColor: "#ffffff",
    fontEmbedCSS,
  });
}
