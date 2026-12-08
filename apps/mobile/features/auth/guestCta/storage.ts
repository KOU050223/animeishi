import AsyncStorage from "@react-native-async-storage/async-storage";
import { parsePendingReturn, serializePendingReturn } from "./pendingReturn";

const STORAGE_KEY = "guestCta:pendingReturn:v1";

let mayHavePending = true;
let consuming: Promise<string | null> | null = null;

export async function savePendingReturn(path: string): Promise<void> {
  mayHavePending = true;
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      serializePendingReturn(path, Date.now()),
    );
  } catch {}
}

export function consumePendingReturn(): Promise<string | null> {
  if (!mayHavePending || consuming) return Promise.resolve(null);
  consuming = (async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw !== null) await AsyncStorage.removeItem(STORAGE_KEY);
      mayHavePending = false;
      return parsePendingReturn(raw, Date.now());
    } catch {
      return null;
    } finally {
      consuming = null;
    }
  })();
  return consuming;
}

export function resetPendingReturnForTest(): void {
  mayHavePending = true;
  consuming = null;
}
