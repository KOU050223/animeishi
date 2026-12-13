import {
  captureTierListImageFile,
  downloadImageFile,
} from "@mobile/features/tier-lists/share/image";
import type { SaveQrImage } from "./types";

export const saveQrImage: SaveQrImage = async (
  target,
  { title, backgroundColor },
) => {
  const file = await captureTierListImageFile(target, {
    title,
    backgroundColor,
  });
  downloadImageFile(file);
};
