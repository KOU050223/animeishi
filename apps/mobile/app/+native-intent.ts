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
    if (url.origin === "https://animeishi.uomi.dev") {
      return `${url.pathname}${url.search}${url.hash}`;
    }
  } catch {}
  return path;
}
