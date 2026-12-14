/** 共有文（ハッシュタグ入り）と URL を OS やサービスの共有画面に渡す。 */
export type ShareSeasonBest = (input: {
  text: string;
  url: string;
}) => Promise<void>;
