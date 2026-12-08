import type { ShareAchievementMessage } from "./types";

type WebNavigator = Navigator & {
  share?: (data: { text: string }) => Promise<void>;
  clipboard?: { writeText(text: string): Promise<void> };
};

/**
 * ユーザー操作の有効期限に縛られるため、呼び出しはボタン押下の中で行い、
 * どちらも失敗したときは "blocked" を返す。
 */
export const shareAchievementMessage: ShareAchievementMessage = async (
  message,
) => {
  const nav = navigator as WebNavigator;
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
