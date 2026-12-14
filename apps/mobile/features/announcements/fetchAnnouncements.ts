import { Platform } from "react-native";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { getAppInfo } from "@mobile/lib/appInfo";
import type { Announcement } from "./types";

const TIMEOUT_MS = 10_000;

export async function fetchAnnouncements(): Promise<Announcement[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const { appVersion } = getAppInfo();
  try {
    const res = await apiClient.announcements.$get(
      {
        query: {
          platform:
            Platform.OS === "ios" || Platform.OS === "web"
              ? Platform.OS
              : "android",
          ...(appVersion !== "unknown" ? { appVersion } : {}),
        },
      },
      {
        fetch: apiFetch({
          allowGuest: true,
          errorMessage: "お知らせを取得できませんでした",
        }),
        init: { signal: controller.signal },
      },
    );
    const body = await readOkJson(res);
    return body.announcements;
  } finally {
    clearTimeout(timeout);
  }
}
