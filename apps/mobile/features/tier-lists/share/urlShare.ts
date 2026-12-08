import type { UseTierUrlShare } from "./types";
import { shareTierListUrl } from "./sheet";

export const useTierUrlShare: UseTierUrlShare = () => ({
  beginShare: () => {},
  cancelShare: () => {},
  shareUrl: shareTierListUrl,
  urlShareElement: null,
});
