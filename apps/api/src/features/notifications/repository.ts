import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@api/db/client";
import {
  activityDigestDeliveries,
  notificationSettings,
  pushTickets,
  pushTokens,
  type PushPlatform,
} from "@api/db/schema";
import { chunk, isUnusableToken, type ExpoPushTicket } from "./expoPush";

/**
 * 1 ユーザーが持てるトークンの数。登録は認証さえあれば何度でもできるため、
 * 古いものから消して 1 人分の送信件数（= サブリクエスト）を抑える。
 */
const MAX_TOKENS_PER_USER = 10;

/** D1 は 1 文のバインド変数が 100 個まで。 */
const D1_MAX_PARAMS = 100;

export type NotificationSettingsValue = {
  enabled: boolean;
  friendActivity: boolean;
  friendRequests: boolean;
};

const DEFAULT_SETTINGS: NotificationSettingsValue = {
  enabled: true,
  friendActivity: true,
  friendRequests: true,
};

export async function registerPushToken(
  db: DrizzleDb,
  userId: string,
  input: { token: string; platform: PushPlatform },
  now: Date = new Date(),
): Promise<void> {
  await db.batch([
    db
      .insert(pushTokens)
      .values({
        token: input.token,
        userId,
        platform: input.platform,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pushTokens.token,
        set: { userId, platform: input.platform, updatedAt: now },
      }),
    db
      .delete(pushTokens)
      .where(
        and(
          eq(pushTokens.userId, userId),
          notInArray(
            pushTokens.token,
            db
              .select({ token: pushTokens.token })
              .from(pushTokens)
              .where(eq(pushTokens.userId, userId))
              .orderBy(desc(pushTokens.updatedAt))
              .limit(MAX_TOKENS_PER_USER),
          ),
        ),
      ),
  ]);
}

export async function deletePushToken(
  db: DrizzleDb,
  userId: string,
  token: string,
): Promise<void> {
  await db
    .delete(pushTokens)
    .where(and(eq(pushTokens.token, token), eq(pushTokens.userId, userId)));
}

export async function getNotificationSettings(
  db: DrizzleDb,
  userId: string,
): Promise<NotificationSettingsValue> {
  const row = await db.query.notificationSettings.findFirst({
    where: eq(notificationSettings.userId, userId),
    columns: { enabled: true, friendActivity: true, friendRequests: true },
  });
  return row ?? DEFAULT_SETTINGS;
}

export async function updateNotificationSettings(
  db: DrizzleDb,
  userId: string,
  patch: Partial<NotificationSettingsValue>,
  now: Date = new Date(),
): Promise<NotificationSettingsValue> {
  const next = { ...(await getNotificationSettings(db, userId)), ...patch };
  await db
    .insert(notificationSettings)
    .values({ userId, ...next, updatedAt: now })
    .onConflictDoUpdate({
      target: notificationSettings.userId,
      set: { ...next, updatedAt: now },
    });
  return next;
}

/** 設定を見て送ってよい種類のフラグを SQL で表す（行が無ければオン）。 */
export function notificationAllowed(kind: "friendActivity" | "friendRequests") {
  const column =
    kind === "friendActivity"
      ? notificationSettings.friendActivity
      : notificationSettings.friendRequests;
  return and(
    sql`coalesce(${notificationSettings.enabled}, 1) = 1`,
    sql`coalesce(${column}, 1) = 1`,
  );
}

export async function listAllowedTokensOf(
  db: DrizzleDb,
  userId: string,
  kind: "friendActivity" | "friendRequests",
): Promise<string[]> {
  const rows = await db
    .select({ token: pushTokens.token })
    .from(pushTokens)
    .leftJoin(
      notificationSettings,
      eq(notificationSettings.userId, pushTokens.userId),
    )
    .where(and(eq(pushTokens.userId, userId), notificationAllowed(kind)));
  return rows.map((row) => row.token);
}

/**
 * 送信結果の書き込み文を作る。ok の ticket は receipt 確認待ちとして残し、
 * 送った時点で DeviceNotRegistered と分かったトークンは消す。
 */
export function buildSendResultStatements(
  db: DrizzleDb,
  tokens: readonly string[],
  tickets: readonly ExpoPushTicket[],
  now: Date,
): BatchItem<"sqlite">[] {
  const okTickets: { ticketId: string; token: string; createdAt: Date }[] = [];
  const invalidTokens: string[] = [];
  tickets.forEach((ticket, i) => {
    const token = tokens[i];
    if (token === undefined) return;
    if (ticket.status === "ok") {
      okTickets.push({ ticketId: ticket.id, token, createdAt: now });
    } else if (isUnusableToken(ticket)) {
      invalidTokens.push(token);
    }
  });
  return [
    ...chunk(okTickets, Math.floor(D1_MAX_PARAMS / 3)).map((rows) =>
      db.insert(pushTickets).values(rows).onConflictDoNothing(),
    ),
    ...deleteTokensStatements(db, invalidTokens),
  ];
}

export function deleteTokensStatements(
  db: DrizzleDb,
  tokens: readonly string[],
): BatchItem<"sqlite">[] {
  return chunk(tokens, D1_MAX_PARAMS).map((part) =>
    db.delete(pushTokens).where(inArray(pushTokens.token, part)),
  );
}

export function recordDigestDeliveriesStatements(
  db: DrizzleDb,
  userIds: readonly string[],
  digestDate: string,
  now: Date,
): BatchItem<"sqlite">[] {
  return chunk(userIds, Math.floor(D1_MAX_PARAMS / 3)).map((part) =>
    db
      .insert(activityDigestDeliveries)
      .values(part.map((userId) => ({ userId, digestDate, sentAt: now })))
      .onConflictDoNothing(),
  );
}

export function deleteTicketsStatements(
  db: DrizzleDb,
  ticketIds: readonly string[],
): BatchItem<"sqlite">[] {
  return chunk(ticketIds, D1_MAX_PARAMS).map((part) =>
    db.delete(pushTickets).where(inArray(pushTickets.ticketId, part)),
  );
}

export async function runBatch(
  db: DrizzleDb,
  statements: BatchItem<"sqlite">[],
): Promise<void> {
  const [first, ...rest] = statements;
  if (!first) return;
  await db.batch([first, ...rest]);
}
