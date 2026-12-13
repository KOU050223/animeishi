import { Alert } from "react-native";
import { TRACK_EVENT_KEYS } from "@animeishi/observability";
import { trackEvent } from "@mobile/lib/events";
import type { PresentTierShareOptions } from "./types";

export const presentTierShareOptions: PresentTierShareOptions = ({
  dialogTitle,
  urlLabel,
  imageLabel,
  cancelLabel,
  onShareUrl,
  onShareImage,
}) => {
  Alert.alert(dialogTitle, undefined, [
    {
      text: urlLabel,
      onPress: () => {
        trackEvent("tier_share", { [TRACK_EVENT_KEYS.method]: "url" });
        onShareUrl();
      },
    },
    {
      text: imageLabel,
      onPress: () => {
        trackEvent("tier_share", { [TRACK_EVENT_KEYS.method]: "image" });
        onShareImage();
      },
    },
    { text: cancelLabel, style: "cancel" },
  ]);
};
