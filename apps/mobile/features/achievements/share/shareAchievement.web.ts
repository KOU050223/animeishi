import type { ShareAchievementMessage } from "./types";

/**
 * ユーザー操作の有効期限に縛られるため、呼び出しはボタン押下の中で行い、
 * どちらも失敗したときは "blocked" を返す。
 */
export const shareAchievementMessage: ShareAchievementMessage = async (
  message,
) => {
  // share・canShare・clipboard は非対応ブラウザや非セキュアコンテキストで存在しない。
  const nav: Partial<Navigator> = navigator;
  if (typeof nav.share === "function") {
    try {
      await nav.share({ text: message });
      return "shared";
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return "shared";
    }
  }
  try {
    if (!nav.clipboard) throw new Error("clipboard unavailable");
    await nav.clipboard.writeText(message);
    return "copied";
  } catch {
    return "blocked";
  }
};
