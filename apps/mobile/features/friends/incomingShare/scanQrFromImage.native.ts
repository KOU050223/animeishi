import { scanFromURLAsync } from "expo-camera";

import type { ScanQrFromImage } from "./types";

export const scanQrFromImage: ScanQrFromImage = async (uri) => {
  const results = await scanFromURLAsync(uri, ["qr"]);
  return results.map((result) => result.data);
};
