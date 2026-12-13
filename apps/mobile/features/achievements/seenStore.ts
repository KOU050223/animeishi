import AsyncStorage from "@react-native-async-storage/async-storage";

const storageKey = (userId: string) => `achievements:seen:v1:${userId}`;

export type SeenAchievementKeys =
  /** この端末で初めて実績を見る（記録が無い） */
  | { status: "none" }
  /** 読み出しに失敗した */
  | { status: "unreadable" }
  | { status: "loaded"; keys: Set<string> };

export async function loadSeenAchievementKeys(
  userId: string,
): Promise<SeenAchievementKeys> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return { status: "none" };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { status: "loaded", keys: new Set() };
    return {
      status: "loaded",
      keys: new Set(parsed.filter((k): k is string => typeof k === "string")),
    };
  } catch {
    return { status: "unreadable" };
  }
}

export async function saveSeenAchievementKeys(
  userId: string,
  keys: Iterable<string>,
): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify([...keys]));
  } catch {}
}
