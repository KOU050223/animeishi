import { trackEvent } from "@mobile/lib/events";
import { shouldRequestStoreReview, type StoreReviewTrigger } from "./policy";
import { requestStoreReview } from "./requestStoreReview";
import {
  incrementExchangeCount,
  loadStoreReviewState,
  saveLastRequestedAt,
} from "./storage";

/** 成功画面のアニメーションと重ならないよう、閉じてから少し待って頼む */
const STORE_REVIEW_DELAY_MS = 800;

/** 成立した名刺交換を数える。オフラインで後から同期できた分もここで数える */
export async function recordExchangeSuccess(count = 1): Promise<void> {
  try {
    await incrementExchangeCount(count);
  } catch {}
}

export async function maybeRequestStoreReview(
  trigger: StoreReviewTrigger,
  now: number = Date.now(),
): Promise<void> {
  try {
    const state = await loadStoreReviewState();
    if (!shouldRequestStoreReview(trigger, state, now)) return;
    if (!(await requestStoreReview())) return;
    await saveLastRequestedAt(now);
    trackEvent("store_review_request", { source: trigger });
  } catch {
    // レビュー依頼の失敗で本来の操作を妨げない
  }
}

export function scheduleStoreReview(trigger: StoreReviewTrigger): void {
  setTimeout(
    () => void maybeRequestStoreReview(trigger),
    STORE_REVIEW_DELAY_MS,
  );
}
