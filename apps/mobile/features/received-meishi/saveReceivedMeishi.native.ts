import { shareTierListImage } from "@mobile/features/tier-lists/share";
import type { SaveReceivedMeishi } from "./types";

export const saveReceivedMeishi: SaveReceivedMeishi = ({ target, title }) =>
  shareTierListImage(target, {
    dialogTitle: title,
    backgroundColor: "#ffffff",
  });
