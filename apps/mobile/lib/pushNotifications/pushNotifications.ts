import type { PushNotificationsPlatform } from "./types";

const unresolved = () => {
  throw new Error(
    "pushNotifications: プラットフォーム実装が解決されていません",
  );
};

export const pushNotifications: PushNotificationsPlatform = {
  isSupported: false,
  getPermission: unresolved,
  requestPermission: unresolved,
  getDeviceToken: unresolved,
  openSystemSettings: unresolved,
  subscribeToOpenedPath: unresolved,
};
