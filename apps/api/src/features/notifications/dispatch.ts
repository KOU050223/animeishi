import type { Context } from "hono";
import { createDb } from "@api/db/client";
import { createExpoPushClient } from "./expoPush";
import {
  sendFriendRequestPush,
  type FriendRequestPushEvent,
} from "./friendRequestPush";

export type PushBindings = {
  /** Expo のアクセストークン（Enhanced Security を有効にしたときだけ必要）。 */
  EXPO_ACCESS_TOKEN?: string;
};

/**
 * 応答を待たせず、送信に失敗しても申請・承認そのものは成功させる。
 * ExecutionContext の無い環境（テストの app.request 等）では送らない。
 */
export function dispatchFriendRequestPush(
  c: Context,
  event: FriendRequestPushEvent,
): void {
  let ctx: Context["executionCtx"];
  try {
    ctx = c.executionCtx;
  } catch {
    return;
  }
  const env = c.env as { DB: D1Database } & PushBindings;
  const task = sendFriendRequestPush(
    createDb(env.DB),
    createExpoPushClient({ accessToken: env.EXPO_ACCESS_TOKEN }),
    event,
  ).catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "friend_request_push_failed",
        kind: event.kind,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  });
  ctx.waitUntil(task);
}
