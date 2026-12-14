import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import type { PushNotificationsPlatform, PushPermission } from "./types";

// アプリを開いている間に届いた通知もバナーで出す。
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function toPermission(
  status: Notifications.NotificationPermissionsStatus,
): PushPermission {
  if (status.granted) return "granted";
  return status.canAskAgain ? "undetermined" : "denied";
}

function openedPath(
  response: Notifications.NotificationResponse | null,
): string | null {
  const path = response?.notification.request.content.data?.path;
  return typeof path === "string" && path.startsWith("/") ? path : null;
}

export const pushNotifications: PushNotificationsPlatform = {
  isSupported: true,
  async getPermission() {
    return toPermission(await Notifications.getPermissionsAsync());
  },
  async requestPermission() {
    return toPermission(await Notifications.requestPermissionsAsync());
  },
  async getDeviceToken() {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return null;
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : {},
    );
    return { token: data, platform: Platform.OS === "ios" ? "ios" : "android" };
  },
  async openSystemSettings() {
    await Linking.openSettings();
  },
  subscribeToOpenedPath(listener) {
    const initial = openedPath(Notifications.getLastNotificationResponse());
    if (initial) {
      Notifications.clearLastNotificationResponse();
      listener(initial);
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const path = openedPath(response);
        if (path) listener(path);
      },
    );
    return () => subscription.remove();
  },
};
