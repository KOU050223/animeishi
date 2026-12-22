import { useCallback, useState } from "react";
import { useAddFriend } from "./useFriends";
import type {
  QrTokenExchange,
  UseQrTokenExchangeParams,
} from "./useQrTokenExchange";

/**
 * QR の中身（`/user/<uid>?qt=...`）をリンクとして開いたときも、アプリ内スキャナと同じく
 * 交換を成立させる（issue #1052）。リンクは転送されうるので、開いただけでは交換せず
 * 本人の確認を挟む。期限切れなどで失敗したら理由を出し、フレンド申請に任せる。
 */
export function useQrTokenExchange({
  uid,
  qrToken,
  enabled,
}: UseQrTokenExchangeParams): QrTokenExchange {
  const { mutate, isPending, error } = useAddFriend();
  const [exchangedKey, setExchangedKey] = useState<string | null>(null);
  const key = uid && qrToken ? `${uid}:${qrToken}` : null;

  const confirm = useCallback(() => {
    if (!key || !qrToken) return;
    mutate(
      { friendId: uid, qrToken },
      { onSuccess: () => setExchangedKey(key) },
    );
  }, [key, uid, qrToken, mutate]);

  return {
    canConfirm: enabled && key !== null && exchangedKey !== key && !error,
    isExchanging: isPending,
    errorMessage: error ? error.message : null,
    confirm,
  };
}
