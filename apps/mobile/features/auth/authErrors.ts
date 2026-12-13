import type { TranslationKey } from "@mobile/lib/i18n/keys";

const CLERK_ERROR_KEYS: Record<string, TranslationKey> = {
  form_password_incorrect: "メールアドレスまたはパスワードが違います",
  form_identifier_not_found: "メールアドレスまたはパスワードが違います",
  form_param_format_invalid: "入力内容の形式が正しくありません",
  form_param_nil: "必須項目が入力されていません",

  form_identifier_exists: "このメールアドレスは既に登録されています",
  form_username_exists: "このユーザー名は既に使われています",

  form_password_pwned:
    "このパスワードは漏洩が確認されています。別のパスワードを設定してください",
  form_password_length_too_short: "パスワードが短すぎます",
  form_password_validation_failed: "パスワードの要件を満たしていません",

  form_code_incorrect: "認証コードが正しくありません",
  verification_expired:
    "認証コードの有効期限が切れました。もう一度お試しください",
  verification_failed: "認証に失敗しました。もう一度お試しください",

  session_exists: "既にサインインしています",
  rate_limit_exceeded:
    "試行回数が上限に達しました。しばらくしてからお試しください",
  too_many_requests: "リクエストが多すぎます。しばらくしてからお試しください",
};

export function throwIfAuthError(error: unknown): void {
  if (error) throw error;
}

export function getClerkErrorCode(err: unknown): string | undefined {
  if (
    typeof err === "object" &&
    err !== null &&
    "errors" in err &&
    Array.isArray(err.errors)
  ) {
    const first = (err as { errors: Array<unknown> }).errors[0];
    if (
      typeof first === "object" &&
      first !== null &&
      "code" in first &&
      typeof first.code === "string"
    ) {
      return (first as { code: string }).code;
    }
  }
  return undefined;
}

export function toAuthErrorMessage(
  err: unknown,
  t: (key: TranslationKey) => string,
  fallbackKey: TranslationKey = "処理に失敗しました。もう一度お試しください",
): string {
  const code = getClerkErrorCode(err);
  const mapped = code ? CLERK_ERROR_KEYS[code] : undefined;
  return t(mapped ?? fallbackKey);
}
