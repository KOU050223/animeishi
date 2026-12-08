import { shareTierListImage } from "@/features/tier-lists/share";
import type { SaveQrImage } from "./types";

export const saveQrImage: SaveQrImage = (target, { title, backgroundColor }) =>
  shareTierListImage(target, { dialogTitle: title, backgroundColor });
