import { useEffect, useState } from "react";
import { useAuth } from "@clerk/expo";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { buildQrExchangeUrl } from "@mobile/features/friends/qrParser";
import { readOfflineExchangeToken } from "@mobile/features/friends/offlineExchangeToken";
import { useProfile } from "@mobile/features/me/useProfile";
import { useQrExchangeToken } from "@mobile/features/friends/useFriends";

export function useExchangeQrValue(): {
  qrValue: string | null;
  nearbyPayload: string | null;
  shareUrl: string | null;
} {
  const { userId, isSignedIn } = useAuth();
  const { data: profile } = useProfile();
  const qrToken = useQrExchangeToken();
  const [offlineToken, setOfflineToken] = useState<string | null>(null);
  const nowMs = useExpiryClock(
    qrToken.data ? qrToken.data.expiresAt * 1000 : null,
  );
  // 端末に保存した offline token は、qt を取れていない（オフラインで起動した）
  // ときの代わり。取れていれば qrToken.data の値を使うので、読むのは userId ごとに 1 回。
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void readOfflineExchangeToken(userId).then((token) => {
      if (!cancelled) setOfflineToken(token);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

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
  const nearbyOt =
    qrToken.data && qrToken.data.offlineExpiresAt * 1000 > nowMs
      ? qrToken.data.offlineToken
      : offlineToken;
  const qrValue = buildQrExchangeUrl(shareUrl, {
    qt,
    ot: qt ? undefined : nearbyOt,
    miniMeishi,
  });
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

/**
 * 期限 expMs を過ぎたら値が進む時計。期限の判定（expiresAt > nowMs）を
 * 期限ちょうどに再評価させるためのもので、それ以外では再描画しない。
 */
function useExpiryClock(expMs: number | null): number {
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    if (expMs === null) return;
    // setTimeout の遅延は 32bit 上限（約 24.8 日）まで。超えると即時
    // 発火扱いになるためキャップする（qt の実際の TTL は 5 分で、
    // 上限を超えるのはテストなど人為的な値だけ）。
    const delay = Math.min(Math.max(expMs - Date.now(), 0), 2 ** 31 - 1);
    // タイマーは期限より 1ms ほど早く発火することがあり、そのまま Date.now()
    // を入れると qt が有効のまま残って二度と再評価されない（このタイマーは
    // 張り直さない）。期限に達したことを確実に反映するため期限以上に揃える。
    const timer = setTimeout(
      () => setNowMs(Math.max(Date.now(), expMs)),
      delay,
    );
    return () => clearTimeout(timer);
  }, [expMs]);
  return nowMs;
}
