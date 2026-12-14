import AsyncStorage from "@react-native-async-storage/async-storage";
import type { StoreReviewState } from "./policy";

const EXCHANGE_COUNT_KEY = "storeReview:exchangeCount:v1";
const LAST_REQUESTED_AT_KEY = "storeReview:lastRequestedAt:v1";

function toNumber(raw: string | null): number | null {
  if (raw == null) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export async function loadStoreReviewState(): Promise<StoreReviewState> {
  const [count, last] = await Promise.all([
    AsyncStorage.getItem(EXCHANGE_COUNT_KEY),
    AsyncStorage.getItem(LAST_REQUESTED_AT_KEY),
  ]);
  return {
    exchangeCount: toNumber(count) ?? 0,
    lastRequestedAt: toNumber(last),
  };
}

export async function incrementExchangeCount(by: number): Promise<void> {
  const { exchangeCount } = await loadStoreReviewState();
  await AsyncStorage.setItem(EXCHANGE_COUNT_KEY, String(exchangeCount + by));
}

export async function saveLastRequestedAt(now: number): Promise<void> {
  await AsyncStorage.setItem(LAST_REQUESTED_AT_KEY, String(now));
}
