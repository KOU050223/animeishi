import type { RequestStoreReview } from "./types";

// Android は配信していないので頼まない（issue #977）
export const requestStoreReview: RequestStoreReview = async () => false;
