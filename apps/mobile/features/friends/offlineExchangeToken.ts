import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "offlineExchangeToken:v1";

type StoredOfflineExchangeToken = {
  userId: string;
  token: string;
  expiresAt: number;
};

export async function saveOfflineExchangeToken(
  stored: StoredOfflineExchangeToken,
): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {}
}

export async function readOfflineExchangeToken(
  userId: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<StoredOfflineExchangeToken>;
    if (
      typeof stored.token !== "string" ||
      stored.userId !== userId ||
      typeof stored.expiresAt !== "number" ||
      stored.expiresAt <= nowSec
    ) {
      return null;
    }
    return stored.token;
  } catch {
    return null;
  }
}
