import type { RequestStoreReview } from "./types";

// Web にはストアの評価がないので頼まない（issue #977）
export const requestStoreReview: RequestStoreReview = async () => false;
