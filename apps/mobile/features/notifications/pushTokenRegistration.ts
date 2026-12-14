import { apiClient, apiFetch } from "@mobile/lib/api";
import { pushNotifications } from "@mobile/lib/pushNotifications";

/** この起動中に API へ登録したトークン。サインアウト時に消すために覚えておく。 */
let registeredToken: string | null = null;

export async function registerThisDevice(): Promise<void> {
  const device = await pushNotifications.getDeviceToken();
  if (!device) return;
  await apiClient.me["push-tokens"].$put(
    { json: device },
    { fetch: apiFetch({ errorMessage: "通知の登録に失敗しました" }) },
  );
  registeredToken = device.token;
}

export function hasRegisteredDevice(): boolean {
  return registeredToken !== null;
}

/** サインアウトの前に呼ぶ。失敗してもサインアウトは止めない。 */
export async function unregisterThisDevice(): Promise<void> {
  const token = registeredToken;
  if (!token) return;
  registeredToken = null;
  await apiClient.me["push-tokens"]
    .$delete(
      { json: { token } },
      { fetch: apiFetch({ errorMessage: "通知の登録解除に失敗しました" }) },
    )
    .catch(() => {});
}

/** 退会したあとは API 側で消えているので、呼び出さずに忘れるだけにする。 */
export function forgetRegisteredDevice(): void {
  registeredToken = null;
}
