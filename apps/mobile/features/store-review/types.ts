/** OS のレビュー依頼を出せたら true。出せない環境では何もせず false */
export type RequestStoreReview = () => Promise<boolean>;
