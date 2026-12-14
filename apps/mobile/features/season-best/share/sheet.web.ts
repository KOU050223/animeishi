import type { ShareSeasonBest } from "./types";

/**
 * Web: X の投稿画面を新しいタブで開く。navigator.share はネットワーク待ちの後だと
 * ユーザー操作の期限切れで拒否されるため、保存とは別のボタン操作から呼ぶ。
 */
export const shareSeasonBest: ShareSeasonBest = async ({ text, url }) => {
  const params = new URLSearchParams({ text, url });
  window.open(
    `https://twitter.com/intent/tweet?${params.toString()}`,
    "_blank",
    "noopener,noreferrer",
  );
};
