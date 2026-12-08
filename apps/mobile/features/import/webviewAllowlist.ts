// ホストの直後はポート・パス等の区切り文字だけを認める。`@`（userinfo）や
// 末尾ドットの偽装（`https://animestore.docomo.ne.jp@evil.com/` 等）を
// 許可ホストと誤認しないため。
const DANIME_WEBVIEW_HOST_PATTERN =
  /^https:\/\/([a-z0-9.-]+?)(:[0-9]+)?([/?#]|$)/i;

export function isDanimeWebViewUrlAllowed(url: string): boolean {
  // WebView が内部的に読み込む空ページは常に許可する。
  if (url === "about:blank") return true;
  const host = DANIME_WEBVIEW_HOST_PATTERN.exec(url)?.[1]?.toLowerCase();
  if (host == null) return false;
  return (
    host === "animestore.docomo.ne.jp" || host.endsWith(".smt.docomo.ne.jp")
  );
}
