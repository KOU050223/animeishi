import type { PresentTierShareOptions } from "./types";

export const presentTierShareOptions: PresentTierShareOptions = ({
  onShareUrl,
}) => {
  onShareUrl();
};
