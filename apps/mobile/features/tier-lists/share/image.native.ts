import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import type { CaptureTierListImageFile, ShareTierListImage } from "./types";

export const shareTierListImage: ShareTierListImage = async (
  target,
  { dialogTitle },
) => {
  const uri = await captureRef(target, { format: "png", quality: 1 });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("この端末では共有を利用できません");
  }
  await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle });
};

export const captureTierListImageFile: CaptureTierListImageFile = () => {
  throw new Error("captureTierListImageFile は Web 専用です");
};
