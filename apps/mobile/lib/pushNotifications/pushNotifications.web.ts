import type { PushNotificationsPlatform } from "./types";

/** Web ではプッシュ通知を扱わない（issue #410）。 */
export const pushNotifications: PushNotificationsPlatform = {
  isSupported: false,
  getPermission: async () => "denied",
  requestPermission: async () => "denied",
  getDeviceToken: async () => null,
  openSystemSettings: async () => {},
  subscribeToOpenedPath: () => () => {},
};
