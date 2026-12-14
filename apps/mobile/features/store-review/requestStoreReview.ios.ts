import * as StoreReview from "expo-store-review";
import type { RequestStoreReview } from "./types";

export const requestStoreReview: RequestStoreReview = async () => {
  if (!(await StoreReview.isAvailableAsync())) return false;
  await StoreReview.requestReview();
  return true;
};
