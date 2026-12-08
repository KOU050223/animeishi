import Constants from "expo-constants";
import type { AppInfo, GetAppInfo } from "./types";

export const getAppInfo: GetAppInfo = (): AppInfo => ({
  appVersion: Constants.expoConfig?.version ?? "unknown",
  commitSha: process.env.EXPO_PUBLIC_COMMIT_SHA,
  environment: process.env.EXPO_PUBLIC_ENVIRONMENT,
});
