import { activityVisibleToFriends } from "../users/visibility";
import { and, count, eq, gte, inArray, max, notExists, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import {
  activities,
  activityDigestDeliveries,
  friends,
  notificationSettings,
  pushTokens,
  users,
} from "@api/db/schema";
import { notBlockedBetween } from "@api/features/users/blockConditions";
import { JST_OFFSET_MS } from "@api/lib/jst";
import {
  EXPO_PUSH_SEND_BATCH,
  type ExpoPushClient,
  type ExpoPushMessage,
} from "./expoPush";
import {
  buildSendResultStatements,
  notificationAllowed,
  recordDigestDeliveriesStatements,
  runBatch,
} from "./repository";

/**
 * 1 回の実行で Expo Push API に送るリクエストの上限。Workers 無料プランの
 * サブリクエスト上限（1 実行 50 回）から D1 の 3 回と余裕を引いた数。
 */
const DIGEST_MAX_SEND_REQUESTS = 40;
/** 20 時 JST。wrangler.toml の crons と一致させる。 */
export const FRIEND_ACTIVITY_DIGEST_CRON = "0 11 * * *";
const DIGEST_WINDOW_MS = 24 * 60 * 60 * 1000;

export type FriendActivitySummary = {
  /** 活動の新しい順。 */
  actorNames: string[];
  activityCount: number;
};

function jstDateString(now: Date): string {
  return new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

export function buildDigestBody(summary: FriendActivitySummary): string {
  const [first, second] = summary.actorNames;
  const n = summary.activityCount;
  if (summary.actorNames.length === 1) {
    return `${first}さんが今日 ${n} 件の記録を更新しました`;
  }
  if (summary.actorNames.length === 2) {
    return `${first}さんと${second}さんが今日 ${n} 件の記録を更新しました`;
  }
  return `${first}さんたち ${summary.actorNames.length} 人が今日 ${n} 件の記録を更新しました`;
}

/**
 * 直近 24 時間のフレンドの活動をユーザーごとに 1 通にまとめて送る。
 * D1 は「誰に・誰の活動が何件」の集計と送信先トークンの 2 回の読み取りと、
 * 送信結果の書き込み batch 1 回だけで済ませる（無料プランは 1 実行 50 回まで）。
 */
export async function sendFriendActivityDigests(
  db: DrizzleDb,
  client: ExpoPushClient,
  now: Date = new Date(),
): Promise<{ recipients: number; messages: number; skipped: number }> {
  const digestDate = jstDateString(now);
  const since = new Date(now.getTime() - DIGEST_WINDOW_MS);

  const [rows, tokenRows] = await db.batch([
    db
      .select({
        recipientId: friends.userId,
        actorName: users.username,
        activityCount: count(),
        lastActivityId: max(activities.id),
      })
      .from(friends)
      .innerJoin(
        activities,
        and(
          eq(activities.userId, friends.friendId),
          gte(activities.createdAt, since),
        ),
      )
      .innerJoin(users, eq(users.id, activities.userId))
      .leftJoin(
        notificationSettings,
        eq(notificationSettings.userId, friends.userId),
      )
      .where(
        and(
          activityVisibleToFriends(activities.type),
          inArray(
            friends.userId,
            db.select({ userId: pushTokens.userId }).from(pushTokens),
          ),
          notificationAllowed("friendActivity"),
          notBlockedBetween(db, friends.userId, friends.friendId),
          notExists(
            db
              .select({ one: sql`1` })
              .from(activityDigestDeliveries)
              .where(
                and(
                  eq(activityDigestDeliveries.userId, friends.userId),
                  eq(activityDigestDeliveries.digestDate, digestDate),
                ),
              ),
          ),
        ),
      )
      .groupBy(friends.userId, activities.userId),
    db
      .select({ token: pushTokens.token, userId: pushTokens.userId })
      .from(pushTokens)
      .leftJoin(
        notificationSettings,
        eq(notificationSettings.userId, pushTokens.userId),
      )
      .where(notificationAllowed("friendActivity")),
  ]);

  const byRecipient = new Map<
    string,
    { actors: { name: string; lastId: number }[]; activityCount: number }
  >();
  for (const row of rows) {
    const entry = byRecipient.get(row.recipientId) ?? {
      actors: [],
      activityCount: 0,
    };
    entry.actors.push({ name: row.actorName, lastId: row.lastActivityId ?? 0 });
    entry.activityCount += row.activityCount;
    byRecipient.set(row.recipientId, entry);
  }

  const tokensByUser = new Map<string, string[]>();
  for (const { token, userId } of tokenRows) {
    if (!byRecipient.has(userId)) continue;
    tokensByUser.set(userId, [...(tokensByUser.get(userId) ?? []), token]);
  }

  const maxMessages = DIGEST_MAX_SEND_REQUESTS * EXPO_PUSH_SEND_BATCH;
  const messages: ExpoPushMessage[] = [];
  const sentRecipients: string[] = [];
  let skipped = 0;
  for (const [userId, entry] of byRecipient) {
    const tokens = tokensByUser.get(userId) ?? [];
    if (tokens.length === 0) continue;
    if (messages.length + tokens.length > maxMessages) {
      skipped++;
      continue;
    }
    const body = buildDigestBody({
      actorNames: entry.actors
        .toSorted((a, b) => b.lastId - a.lastId)
        .map((actor) => actor.name),
      activityCount: entry.activityCount,
    });
    for (const token of tokens) {
      messages.push({
        to: token,
        title: "フレンドの活動",
        body,
        sound: "default",
        data: {
          type: "friend_activity_digest",
          path: "/",
        },
      });
    }
    sentRecipients.push(userId);
  }

  if (skipped > 0) {
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "friend_activity_digest_capped",
        skipped,
      }),
    );
  }
  if (messages.length === 0) {
    return { recipients: 0, messages: 0, skipped };
  }

  const tickets = await client.send(messages);
  await runBatch(db, [
    ...recordDigestDeliveriesStatements(db, sentRecipients, digestDate, now),
    ...buildSendResultStatements(
      db,
      messages.map((m) => m.to),
      tickets,
      now,
    ),
  ]);
  return {
    recipients: sentRecipients.length,
    messages: messages.length,
    skipped,
  };
}
