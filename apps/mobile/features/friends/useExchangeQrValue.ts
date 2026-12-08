import { useEffect, useState } from "react";
import { useAuth } from "@clerk/expo";
import { buildProfileUrl } from "@/lib/profileUrl";
import { buildQrExchangeUrl } from "@/features/friends/qrParser";
import { readOfflineExchangeToken } from "@/features/friends/offlineExchangeToken";
import { useProfile } from "@/features/me/useProfile";
import { useQrExchangeToken } from "@/features/friends/useFriends";

export function useExchangeQrValue(): {
  qrValue: string | null;
  nearbyPayload: string | null;
  shareUrl: string | null;
} {
  const { userId, isSignedIn } = useAuth();
  const { data: profile } = useProfile();
  const qrToken = useQrExchangeToken();
  const [offlineToken, setOfflineToken] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- #928
    const expMs = qrToken.data ? qrToken.data.expiresAt * 1000 : null;
    // setTimeout の遅延は 32bit 上限（約 24.8 日）まで。超えると即時
    // 発火扱いになるためキャップする（qt の実際の TTL は 5 分で、
    // 上限を超えるのはテストなど人為的な値だけ）。
    const delay =
      expMs === null
        ? 2 ** 31 - 1
        : Math.min(Math.max(expMs - Date.now(), 0), 2 ** 31 - 1);
    // タイマーは期限より 1ms ほど早く発火することがあり、そのまま Date.now()
    // を入れると qt が有効のまま残って二度と再評価されない（このタイマーは
    // 張り直さない）。期限に達したことを確実に反映するため期限以上に揃える。
    const timer = setTimeout(
      () => setNowMs(Math.max(Date.now(), expMs ?? 0)),
      delay,
    );
    let cancelled = false;
    if (userId) {
      void readOfflineExchangeToken(userId).then((token) => {
        if (!cancelled) setOfflineToken(token);
      });
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [userId, qrToken.dataUpdatedAt, qrToken.errorUpdatedAt]);

  if (!isSignedIn || !userId) {
    return { qrValue: null, nearbyPayload: null, shareUrl: null };
  }
  const shareUrl = buildProfileUrl(userId) ?? userId;
  const qt =
    qrToken.data && qrToken.data.expiresAt * 1000 > nowMs
      ? qrToken.data.token
      : undefined;
  const miniMeishi = {
    username: profile?.username,
    avatarUrl: profile?.profileImageUrl ?? undefined,
  };
  const qrValue = buildQrExchangeUrl(shareUrl, {
    qt,
    ot: qt ? undefined : offlineToken,
    miniMeishi,
  });
  const nearbyOt =
    qrToken.data && qrToken.data.offlineExpiresAt * 1000 > nowMs
      ? qrToken.data.offlineToken
      : offlineToken;
  const nearbyPayload =
    qt || nearbyOt
      ? buildQrExchangeUrl(shareUrl, {
          qt,
          ot: nearbyOt,
          miniMeishi,
          includeOfflineWithQt: true,
        })
      : null;
  return { qrValue, nearbyPayload, shareUrl };
}
