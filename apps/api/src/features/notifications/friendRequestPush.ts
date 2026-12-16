import { eq } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { users } from "@api/db/schema";
import type { ExpoPushClient } from "./expoPush";
import {
  buildSendResultStatements,
  listAllowedTokensOf,
  runBatch,
} from "./repository";

export type FriendRequestPushEvent = {
  kind: "received" | "accepted";
  /** 通知を受け取る人。received なら申請の相手、accepted なら申請した人。 */
  recipientId: string;
  /** 操作した人。 */
  actorId: string;
};

function buildFriendRequestBody(
  kind: FriendRequestPushEvent["kind"],
  actorName: string,
): string {
  return kind === "received"
    ? `${actorName}さんからフレンド申請が届きました`
    : `${actorName}さんがフレンド申請を承認しました`;
}

export async function sendFriendRequestPush(
  db: DrizzleDb,
  client: ExpoPushClient,
  event: FriendRequestPushEvent,
  now: Date = new Date(),
): Promise<number> {
  const [tokens, actor] = await Promise.all([
    listAllowedTokensOf(db, event.recipientId, "friendRequests"),
    db.query.users.findFirst({
      where: eq(users.id, event.actorId),
      columns: { username: true },
    }),
  ]);
  if (tokens.length === 0 || !actor) return 0;

  const body = buildFriendRequestBody(event.kind, actor.username);
  const tickets = await client.send(
    tokens.map((to) => ({
      to,
      title: "フレンド",
      body,
      sound: "default" as const,
      data: {
        type: `friend_request_${event.kind}`,
        path: "/(tabs)/card?section=friends&requests=open",
      },
    })),
  );
  await runBatch(db, buildSendResultStatements(db, tokens, tickets, now));
  return tokens.length;
}
