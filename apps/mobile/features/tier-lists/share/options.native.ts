import { Alert } from "react-native";
import { trackEventAttributes } from "@animeishi/observability";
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
        trackEvent("tier_share", trackEventAttributes({ method: "url" }));
        onShareUrl();
      },
    },
    {
      text: imageLabel,
      onPress: () => {
        trackEvent("tier_share", trackEventAttributes({ method: "image" }));
        onShareImage();
      },
    },
    { text: cancelLabel, style: "cancel" },
  ]);
};
