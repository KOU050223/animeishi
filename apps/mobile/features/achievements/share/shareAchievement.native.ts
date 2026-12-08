import { Share } from "react-native";
import type { ShareAchievementMessage } from "./types";

export const shareAchievementMessage: ShareAchievementMessage = async (
  message,
) => {
  await Share.share({ message });
  return "shared";
};
