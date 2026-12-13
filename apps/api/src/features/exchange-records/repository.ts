import { and, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { exchangeRecords } from "@api/db/schema";
import type { ExchangeRecord, ExchangeRecordSource } from "@api/db/schema";
import { jstDayRange } from "@api/lib/jst";
import { copyPublicCardSnapshot } from "./cardSnapshot";
import { toUnixSeconds } from "@api/db/unixSeconds";

export class ExchangeRecordNotFoundError extends Error {
  constructor(recordId: number) {
    super(`交換記録が見つかりません: ${recordId}`);
    this.name = "ExchangeRecordNotFoundError";
  }
}

export class NotFriendError extends Error {
  constructor(friendId: string) {
    super(`フレンドではありません: ${friendId}`);
    this.name = "NotFriendError";
  }
}

export function deleteExchangeRecordsBetween(
  db: DrizzleDb,
  userA: string,
  userB: string,
) {
  return db
    .delete(exchangeRecords)
    .where(
      or(
        and(
          eq(exchangeRecords.ownerId, userA),
          eq(exchangeRecords.friendId, userB),
        ),
        and(
          eq(exchangeRecords.ownerId, userB),
          eq(exchangeRecords.friendId, userA),
        ),
      ),
    );
}

export async function listCardSnapshotKeysBetween(
  db: DrizzleDb,
  userA: string,
  userB: string,
): Promise<string[]> {
  const rows = await db
    .select({ key: exchangeRecords.cardSnapshotKey })
    .from(exchangeRecords)
    .where(
      or(
        and(
          eq(exchangeRecords.ownerId, userA),
          eq(exchangeRecords.friendId, userB),
        ),
        and(
          eq(exchangeRecords.ownerId, userB),
          eq(exchangeRecords.friendId, userA),
        ),
      ),
    );
  return rows.map((r) => r.key).filter((k): k is string => k !== null);
}

export async function listCardSnapshotKeysForUserDeletion(
  db: DrizzleDb,
  userId: string,
): Promise<string[]> {
  const rows = await db
    .select({ key: exchangeRecords.cardSnapshotKey })
    .from(exchangeRecords)
    .where(
      or(
        eq(exchangeRecords.ownerId, userId),
        eq(exchangeRecords.friendId, userId),
      ),
    );
  return rows.map((r) => r.key).filter((k): k is string => k !== null);
}

async function findSameMeetingRecord(
  db: DrizzleDb,
  opts: {
    ownerId: string;
    friendId: string;
    metAt: Date;
    placeName: string | null;
    eventName: string | null;
  },
): Promise<ExchangeRecord | undefined> {
  const { start, end } = jstDayRange(opts.metAt);
  return db.query.exchangeRecords.findFirst({
    where: and(
      eq(exchangeRecords.ownerId, opts.ownerId),
      eq(exchangeRecords.friendId, opts.friendId),
      gte(exchangeRecords.metAt, start),
      lt(exchangeRecords.metAt, end),
      opts.placeName === null
        ? isNull(exchangeRecords.placeName)
        : eq(exchangeRecords.placeName, opts.placeName),
      opts.eventName === null
        ? isNull(exchangeRecords.eventName)
        : eq(exchangeRecords.eventName, opts.eventName),
    ),
  });
}

async function ensureMeetingRecord(
  db: DrizzleDb,
  opts: {
    ownerId: string;
    friendId: string;
    source: ExchangeRecordSource;
    metAt: Date;
    placeName: string | null;
    eventName: string | null;
  },
): Promise<{ record: ExchangeRecord; created: boolean }> {
  const { start, end } = jstDayRange(opts.metAt);
  const now = new Date();
  const inserted = await db.run(sql`
    INSERT INTO ${exchangeRecords} (
      owner_id, friend_id, source, met_at, place_name,
      event_name, card_snapshot_key, created_at, updated_at
    )
    SELECT ${opts.ownerId}, ${opts.friendId}, ${opts.source},
      ${toUnixSeconds(opts.metAt)}, ${opts.placeName},
      ${opts.eventName}, NULL, ${toUnixSeconds(now)}, ${toUnixSeconds(now)}
    WHERE NOT EXISTS (
      SELECT 1 FROM ${exchangeRecords}
      WHERE owner_id = ${opts.ownerId}
        AND friend_id = ${opts.friendId}
        AND met_at >= ${toUnixSeconds(start)}
        AND met_at < ${toUnixSeconds(end)}
        AND place_name IS ${opts.placeName}
        AND event_name IS ${opts.eventName}
    )
  `);
  const record = await findSameMeetingRecord(db, opts);
  if (!record) throw new Error("交換記録の作成に失敗しました");
  return { record, created: inserted.meta.changes > 0 };
}

async function createDedupedRecord(
  db: DrizzleDb,
  avatars: R2Bucket | null,
  opts: {
    ownerId: string;
    friendId: string;
    source: ExchangeRecordSource;
    metAt: Date;
    placeName: string | null;
    eventName: string | null;
  },
): Promise<{ record: ExchangeRecord; created: boolean }> {
  const { record, created } = await ensureMeetingRecord(db, opts);
  if (created && avatars) {
    const key = await copyPublicCardSnapshot(
      db,
      avatars,
      opts.ownerId,
      opts.friendId,
    );
    if (key) {
      await db
        .update(exchangeRecords)
        .set({ cardSnapshotKey: key })
        .where(eq(exchangeRecords.id, record.id));
      record.cardSnapshotKey = key;
    }
  }
  return { record, created };
}

export async function createInitialExchangeRecords(opts: {
  db: DrizzleDb;
  avatars: R2Bucket | null;
  userA: string;
  userB: string;
  source: ExchangeRecordSource;
  metAt: Date;
}): Promise<{ forA: ExchangeRecord; forB: ExchangeRecord }> {
  const forA = await createDedupedRecord(opts.db, opts.avatars, {
    ownerId: opts.userA,
    friendId: opts.userB,
    source: opts.source,
    metAt: opts.metAt,
    placeName: null,
    eventName: null,
  });
  const forB = await createDedupedRecord(opts.db, opts.avatars, {
    ownerId: opts.userB,
    friendId: opts.userA,
    source: opts.source,
    metAt: opts.metAt,
    placeName: null,
    eventName: null,
  });
  return { forA: forA.record, forB: forB.record };
}

export async function createReunionRecords(opts: {
  db: DrizzleDb;
  avatars: R2Bucket | null;
  userA: string;
  userB: string;
  metAt: Date;
}): Promise<{ forA: ExchangeRecord; forB: ExchangeRecord }> {
  const forA = await createDedupedRecord(opts.db, opts.avatars, {
    ownerId: opts.userA,
    friendId: opts.userB,
    source: "qr",
    metAt: opts.metAt,
    placeName: null,
    eventName: null,
  });
  const forB = await createDedupedRecord(opts.db, opts.avatars, {
    ownerId: opts.userB,
    friendId: opts.userA,
    source: "qr",
    metAt: opts.metAt,
    placeName: null,
    eventName: null,
  });
  return { forA: forA.record, forB: forB.record };
}

export async function countMeetingRecords(
  db: DrizzleDb,
  ownerId: string,
  friendId: string,
): Promise<number> {
  const rows = await db
    .select({ id: exchangeRecords.id })
    .from(exchangeRecords)
    .where(
      and(
        eq(exchangeRecords.ownerId, ownerId),
        eq(exchangeRecords.friendId, friendId),
      ),
    );
  return rows.length;
}

export function exchangeRecordsRepository(
  db: DrizzleDb,
  currentUserId: string,
  avatars?: R2Bucket,
) {
  return {
    async create(
      friendId: string,
      input: {
        placeName: string | null;
        eventName: string | null;
      },
    ): Promise<{ record: ExchangeRecord; created: boolean }> {
      const friend = await db.query.friends.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.friendId, friendId)),
        columns: { id: true },
      });
      if (!friend) throw new NotFriendError(friendId);
      return createDedupedRecord(db, avatars ?? null, {
        ownerId: currentUserId,
        friendId,
        source: "manual",
        metAt: new Date(),
        placeName: input.placeName,
        eventName: input.eventName,
      });
    },
    async listMine(): Promise<ExchangeRecord[]> {
      return db
        .select()
        .from(exchangeRecords)
        .where(eq(exchangeRecords.ownerId, currentUserId))
        .orderBy(desc(exchangeRecords.metAt), desc(exchangeRecords.id));
    },

    async update(
      recordId: number,
      input: {
        placeName: string | null;
        eventName: string | null;
      },
    ): Promise<ExchangeRecord> {
      const existing = await db.query.exchangeRecords.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.id, recordId), eq_(t.ownerId, currentUserId)),
      });
      if (!existing) throw new ExchangeRecordNotFoundError(recordId);

      const now = new Date();
      await db
        .update(exchangeRecords)
        .set({
          placeName: input.placeName,
          eventName: input.eventName,
          updatedAt: now,
        })
        .where(eq(exchangeRecords.id, recordId));
      const updated = await db.query.exchangeRecords.findFirst({
        where: eq(exchangeRecords.id, recordId),
      });
      if (!updated) throw new Error("交換記録の更新に失敗しました");
      return updated;
    },

    async snapshotKeyForDelete(recordId: number): Promise<string | null> {
      const row = await db.query.exchangeRecords.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.id, recordId), eq_(t.ownerId, currentUserId)),
        columns: { cardSnapshotKey: true },
      });
      if (!row) throw new ExchangeRecordNotFoundError(recordId);
      return row.cardSnapshotKey;
    },

    async remove(recordId: number): Promise<void> {
      const deleted = await db
        .delete(exchangeRecords)
        .where(
          and(
            eq(exchangeRecords.id, recordId),
            eq(exchangeRecords.ownerId, currentUserId),
          ),
        )
        .returning({ id: exchangeRecords.id });
      if (deleted.length === 0) throw new ExchangeRecordNotFoundError(recordId);
    },
  };
}
