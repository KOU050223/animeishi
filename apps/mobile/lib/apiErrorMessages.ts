import i18next from "i18next";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

const API_ERROR_MESSAGE_KEYS = {
  rate_limited: "リクエストが多すぎます。しばらくしてからお試しください",
  duplicate_target: "同じユーザーへの通報は24時間に1回までです",
  hourly_limit:
    "通報の送信回数が上限に達しました。しばらくしてから再度お試しください",
  generation_limit:
    "試行回数が上限に達しました。しばらくしてからお試しください",
  annict_token_required: "Annict 連携が必要です",
  image_too_large: "画像サイズが大きすぎます",
  invalid_image_format: "対応していない画像形式です",
  meishi_asset_limit: "アップロードできる画像数の上限に達しました",
  meishi_card_limit: "名刺は最大 20 枚まで作成できます",
  meishi_document_too_large: "名刺のデータサイズが大きすぎます",
  meishi_card_conflict: "名刺が別の端末で更新されています",
  meishi_card_not_found: "この名刺は見つかりませんでした",
  username_required: "ユーザー名を入力してください",
  username_too_short: "ユーザー名は2文字以上で入力してください",
  username_too_long: "ユーザー名は20文字以内で入力してください",
  username_invalid_chars: "ユーザー名に使用できない文字が含まれています",
  username_reserved: "別のユーザー名を選択してください",
  comment_too_long: "コメントは500文字以内で入力してください",
  inappropriate_content: "不適切な内容が含まれています",
  duplicate_genre: "ジャンルが重複しています",
  handle_required: "ハンドルを入力してください",
  handle_too_short: "ハンドルは3文字以上で入力してください",
  handle_too_long: "ハンドルは20文字以内で入力してください",
  handle_invalid_chars:
    "ハンドルには英小文字・数字・アンダースコアだけを使えます",
  handle_reserved: "このハンドルは使用できません",
  handle_taken: "このハンドルはすでに使われています",
} satisfies Record<string, TranslationKey>;

export function apiErrorMessageKey(
  code: string | undefined,
): TranslationKey | undefined {
  if (!code) return undefined;
  return (API_ERROR_MESSAGE_KEYS as Record<string, TranslationKey>)[code];
}

export function apiErrorMessage(code: string | undefined): string | undefined {
  const key = apiErrorMessageKey(code);
  // i18next 未初期化の環境（単体テスト等）では t() が空文字列（v26 以前は
  // undefined）を返す。その場合はキー（ja 文言）をそのまま返す。
  return key ? i18next.t(key) || key : undefined;
}
