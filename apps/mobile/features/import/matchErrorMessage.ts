import { ApiRequestError } from "@mobile/lib/apiError";

const GENERIC_MESSAGE = "照合に失敗しました。時間をおいて再度お試しください。";

const MESSAGES_BY_CODE: Record<string, string> = {
  annict_token_invalid:
    "Annict 連携が無効になっています。設定から連携し直してください。",
  annict_token_required:
    "Annict 連携が無効になっています。設定から連携し直してください。",
  annict_upstream:
    "Annict との通信に失敗しました。時間をおいて再度お試しください。",
  annict_rate_limited:
    "Annict が混み合っています。時間をおいて再度お試しください。",
  internal_error:
    "サーバーエラーが発生しました。時間をおいて再度お試しください。",
};

export function danimeMatchErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return MESSAGES_BY_CODE[error.code ?? ""] ?? GENERIC_MESSAGE;
  }
  if (error instanceof TypeError) {
    return "通信に失敗しました。ネットワーク接続を確認して再度お試しください。";
  }
  return error instanceof Error ? error.message : GENERIC_MESSAGE;
}
