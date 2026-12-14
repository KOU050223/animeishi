import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SeenAnnouncementIds } from "./types";

const STORAGE_KEY = "announcements:seen:v1";

export async function loadSeenAnnouncementIds(): Promise<SeenAnnouncementIds> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { status: "none" };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { status: "loaded", ids: new Set() };
    return {
      status: "loaded",
      ids: new Set(parsed.filter((id): id is number => Number.isInteger(id))),
    };
  } catch {
    return { status: "unreadable" };
  }
}

export async function saveSeenAnnouncementIds(
  ids: readonly number[],
): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {}
}
