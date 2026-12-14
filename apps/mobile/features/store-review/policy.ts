export type StoreReviewTrigger = "exchange" | "tier_list";

/** 名刺交換で頼むのは、その端末での交換がこの回数に達してから */
const EXCHANGE_COUNT_THRESHOLD = 3;

/** 前回頼んでからあける間隔（交換と Tier 表で共通） */
export const REQUEST_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;

export type StoreReviewState = {
  exchangeCount: number;
  lastRequestedAt: number | null;
};

export function shouldRequestStoreReview(
  trigger: StoreReviewTrigger,
  state: StoreReviewState,
  now: number,
): boolean {
  if (
    state.lastRequestedAt != null &&
    now - state.lastRequestedAt < REQUEST_INTERVAL_MS
  ) {
    return false;
  }
  if (trigger === "exchange") {
    return state.exchangeCount >= EXCHANGE_COUNT_THRESHOLD;
  }
  return true;
}
