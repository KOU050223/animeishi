import AsyncStorage from "@react-native-async-storage/async-storage";
import { parsePendingReturn, serializePendingReturn } from "./pendingReturn";

const STORAGE_KEY = "guestCta:pendingReturn:v1";

type PendingReturnState =
  | { status: "unchecked" }
  | { status: "consuming"; token: number }
  | { status: "empty" };

let state: PendingReturnState = { status: "unchecked" };
let nextToken = 0;

export async function savePendingReturn(path: string): Promise<void> {
  state = { status: "unchecked" };
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      serializePendingReturn(path, Date.now()),
    );
  } catch {}
}

export async function consumePendingReturn(): Promise<string | null> {
  if (state.status !== "unchecked") return null;
  const token = ++nextToken;
  state = { status: "consuming", token };
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw !== null) await AsyncStorage.removeItem(STORAGE_KEY);
    if (state.status === "consuming" && state.token === token) {
      state = { status: "empty" };
    }
    return parsePendingReturn(raw, Date.now());
  } catch {
    if (state.status === "consuming" && state.token === token) {
      state = { status: "unchecked" };
    }
    return null;
  }
}

export function resetPendingReturnForTest(): void {
  state = { status: "unchecked" };
}
