import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useFriends } from "@mobile/features/friends/useFriends";
import { pushNotifications } from "@mobile/lib/pushNotifications";
import { registerThisDevice } from "./pushTokenRegistration";

/**
 * 許可済みなら起動のたびにトークンを登録し直す。許可をまだ聞いていなければ、
 * 通知の価値が伝わるフレンドが 1 人以上できたときに初めて許可を求める
 * （iOS の許可ダイアログは一度しか出せないため、初回起動では出さない）。
 */
export function usePushNotificationSetup(): void {
  const { isSignedIn, userId } = useAuth();
  const friends = useFriends();
  const hasFriend = (friends.data?.length ?? 0) > 0;
  const handledUserId = useRef<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!pushNotifications.isSupported || !isSignedIn || !userId) return;
    if (handledUserId.current === userId) return;
    let cancelled = false;
    void (async () => {
      let permission = await pushNotifications.getPermission();
      if (permission === "undetermined") {
        if (!hasFriend) return;
        permission = await pushNotifications.requestPermission();
      }
      if (cancelled) return;
      handledUserId.current = userId;
      if (permission === "granted") await registerThisDevice();
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, userId, hasFriend]);

  useEffect(() => {
    if (!pushNotifications.isSupported) return;
    return pushNotifications.subscribeToOpenedPath((path) => {
      if (path !== "/friends" && !path.startsWith("/friends?")) {
        router.push(path);
        return;
      }
      const separator = path.includes("?") ? "&" : "?";
      router.push(`${path}${separator}openedAt=${Date.now()}`);
    });
  }, [router]);
}
