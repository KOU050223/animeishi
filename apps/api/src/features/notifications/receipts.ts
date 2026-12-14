import { asc, inArray, lte } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { pushTickets } from "@api/db/schema";
import {
  EXPO_PUSH_RECEIPT_BATCH,
  chunk,
  isDeviceNotRegistered,
  type ExpoPushClient,
} from "./expoPush";
import { deleteTokensStatements, runBatch } from "./repository";

/** Expo は送信から 15 分ほどで receipt を用意する。 */
const RECEIPT_READY_MS = 15 * 60 * 1000;
/** receipt が残るのはおよそ 24 時間。過ぎた ticket は確かめずに捨てる。 */
const RECEIPT_EXPIRES_MS = 24 * 60 * 60 * 1000;

/**
 * receipt を確かめ、DeviceNotRegistered のトークンを消す。
 * 30 分おきの Cron に相乗りするため、1 回の実行で Expo への問い合わせは
 * 1 回（最大 1000 件）、D1 は読み取り 1 回と書き込み batch 1 回に抑える。
 */
export async function checkPushReceipts(
  db: DrizzleDb,
  client: ExpoPushClient,
  now: Date = new Date(),
): Promise<{ checked: number; removedTokens: number }> {
  const tickets = await db
    .select()
    .from(pushTickets)
    .where(
      lte(pushTickets.createdAt, new Date(now.getTime() - RECEIPT_READY_MS)),
    )
    .orderBy(asc(pushTickets.createdAt))
    .limit(EXPO_PUSH_RECEIPT_BATCH);
  if (tickets.length === 0) return { checked: 0, removedTokens: 0 };

  const receipts = await client.getReceipts(tickets.map((t) => t.ticketId));
  const expiredBefore = now.getTime() - RECEIPT_EXPIRES_MS;
  const doneTicketIds: string[] = [];
  const invalidTokens = new Set<string>();
  for (const ticket of tickets) {
    const receipt = receipts[ticket.ticketId];
    if (receipt) {
      doneTicketIds.push(ticket.ticketId);
      if (isDeviceNotRegistered(receipt)) invalidTokens.add(ticket.token);
    } else if (ticket.createdAt.getTime() <= expiredBefore) {
      doneTicketIds.push(ticket.ticketId);
    }
  }

  await runBatch(db, [
    ...chunk(doneTicketIds, 100).map((ids) =>
      db.delete(pushTickets).where(inArray(pushTickets.ticketId, ids)),
    ),
    ...deleteTokensStatements(db, [...invalidTokens]),
  ]);
  return { checked: tickets.length, removedTokens: invalidTokens.size };
}
