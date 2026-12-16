import * as ExpoHaptics from "expo-haptics";
import type { StampImpact } from "./types";

export const stampImpact: StampImpact = () => {
  void ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
};
