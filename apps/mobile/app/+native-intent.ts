// expo-sharing の受信共有（iOS Share Extension / Android intent）は
// `<scheme>://expo-sharing` を開いてアプリを起動する（issue #316）。
// そのディープリンクだけ名刺受け取り画面に振り替え、
// QR の animeishi://user/... や OAuth コールバック等の他 URL は素通しする。
export function redirectSystemPath({ path }: { path: string }) {
  try {
    const url = new URL(path);
    if (url.hostname === "expo-sharing") {
      return "/incoming-share";
    }
    // Universal Links で開いた本番 Web の URL は expo-router の内部ルート
    // として解釈できるよう、オリジンを落とす。クエリ（?qt= 等）は保持する。
    if (url.origin === "https://animeishi.uomi.dev") {
      return `${url.pathname}${url.search}${url.hash}`;
    }
  } catch {
    // パース不能なパスは expo-router 既定の処理に委ねる
  }
  return path;
}
