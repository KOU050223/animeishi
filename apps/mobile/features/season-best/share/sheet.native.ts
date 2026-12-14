import { Share } from "react-native";
import type { ShareSeasonBest } from "./types";

/** iOS/Android: OS の共有シートを開く。Android は message しか読まないため本文に URL も入れる。 */
export const shareSeasonBest: ShareSeasonBest = async ({ text, url }) => {
  await Share.share({ message: `${text}\n${url}`, url });
};
