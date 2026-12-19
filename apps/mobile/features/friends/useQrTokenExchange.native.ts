import { useEffect, useRef } from "react";
import { useAddFriend } from "./useFriends";
import type { UseQrTokenExchangeParams } from "./useQrTokenExchange";

/**
 * QR の中身（`/user/<uid>?qt=...`）をリンクとして開いたときも、アプリ内スキャナと同じく
 * その場で交換を成立させる（issue #1052）。期限切れなどで失敗したら何もせず、
 * プロフィールのフレンド申請に任せる。
 */
export function useQrTokenExchange({
  uid,
  qrToken,
  enabled,
}: UseQrTokenExchangeParams): void {
  const { mutate } = useAddFriend();
  const attemptedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !uid || !qrToken) return;
    const key = `${uid}:${qrToken}`;
    if (attemptedRef.current === key) return;
    attemptedRef.current = key;
    mutate({ friendId: uid, qrToken });
  }, [enabled, uid, qrToken, mutate]);
}
