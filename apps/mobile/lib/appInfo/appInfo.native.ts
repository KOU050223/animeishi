import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import type { AppInfo, GetAppInfo } from "./types";

// updateId は組み込みバンドル・Expo Go では null になる。
export const getAppInfo: GetAppInfo = (): AppInfo => ({
  appVersion:
    Application.nativeApplicationVersion ??
    Constants.expoConfig?.version ??
    "unknown",
  buildVersion: Application.nativeBuildVersion ?? undefined,
  updateId: Updates.updateId ?? undefined,
  environment: process.env.EXPO_PUBLIC_ENVIRONMENT,
});
