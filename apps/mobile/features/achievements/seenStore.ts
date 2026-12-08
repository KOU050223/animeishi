import AsyncStorage from "@react-native-async-storage/async-storage";

const storageKey = (userId: string) => `achievements:seen:v1:${userId}`;

export async function loadSeenAchievementKeys(
  userId: string,
): Promise<Set<string> | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((k): k is string => typeof k === "string"));
  } catch {
    return null;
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
