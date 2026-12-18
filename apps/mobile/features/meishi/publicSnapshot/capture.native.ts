import { captureRef } from "react-native-view-shot";
import type { RefObject } from "react";
import type { ViewInstance } from "react-native";
import { readLocalFileBlob } from "@mobile/lib/readLocalFileBlob";

export async function capturePublicSnapshot(
  ref: RefObject<ViewInstance | null>,
  _fontEmbedCSS?: string,
): Promise<Blob> {
  const uri = await captureRef(ref, { format: "png", quality: 1, width: 1280 });
  return readLocalFileBlob(uri);
}
