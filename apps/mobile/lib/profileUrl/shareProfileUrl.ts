import { validateHandle } from "@animeishi/shared";
import { webUrl } from "@mobile/lib/webUrl";

/** コピー・共有用の公開プロフィール URL。QR・印刷物の恒久 URL とは分ける。 */
export function buildShareProfileUrl(
  userId: string | null | undefined,
  handle?: string | null,
): string | null {
  if (!userId) return null;
  if (handle && validateHandle(handle).ok) {
    return `${webUrl}/${encodeURIComponent(handle)}`;
  }
  return `${webUrl}/user/${encodeURIComponent(userId)}`;
}
