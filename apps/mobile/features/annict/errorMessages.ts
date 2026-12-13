import type { TranslationKey } from "@mobile/lib/i18n/keys";

export function annictErrorKey(reason: string): TranslationKey {
  switch (reason) {
    case "access_denied":
      return "連携をキャンセルしました";
    case "not_configured":
      return "Annict 連携が構成されていません";
    case "state_mismatch":
      return "認証情報が一致しませんでした。もう一度お試しください";
    case "exchange_failed":
    case "browser_failed":
    case "unauthorized":
      return "Annict 連携に失敗しました。もう一度お試しください";
    default:
      return "予期しないエラーが発生しました";
  }
}
