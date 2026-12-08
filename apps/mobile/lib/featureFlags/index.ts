import { danimeImport } from "./danimeImport";
import { googleSignIn } from "./googleSignIn";
import { passkey } from "./passkey";
import { smartAppBanner } from "./smartAppBanner";

export const featureFlags = {
  debugPanel: __DEV__ && process.env.EXPO_PUBLIC_FEATURE_DEBUG_PANEL === "true",
  danimeImport,
  characterTierList:
    process.env.EXPO_PUBLIC_FEATURE_CHARACTER_TIER_LIST === "true",
  customTierList: process.env.EXPO_PUBLIC_FEATURE_CUSTOM_TIER_LIST === "true",
  googleSignIn,
  passkey,
  smartAppBanner,
} as const;
