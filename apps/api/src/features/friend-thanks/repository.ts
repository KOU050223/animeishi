import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { friends, friendThanks, users } from "@api/db/schema";
import type { FriendThanksPresetKey } from "@api/db/schema";
import { jstDayRange } from "@api/lib/jst";
import { NotFriendError } from "../exchange-records/repository";
import { toUnixSeconds } from "@api/db/unixSeconds";

export class FriendThanksNotFoundError extends Error {
  constructor(thanksId: number) {
    super(`お礼が見つかりません: ${thanksId}`);
    this.name = "FriendThanksNotFoundError";
  }
}

export class FriendThanksDailyLimitError extends Error {
  constructor(friendId: string) {
    super(`この相手へのお礼は今日すでに送っています: ${friendId}`);
    this.name = "FriendThanksDailyLimitError";
  }
}

export function deleteFriendThanksBetween(
  db: DrizzleDb,
  userA: string,
  userB: string,
) {
  return db
    .delete(friendThanks)
    .where(
      or(
        and(
          eq(friendThanks.senderId, userA),
          eq(friendThanks.recipientId, userB),
        ),
        and(
          eq(friendThanks.senderId, userB),
          eq(friendThanks.recipientId, userA),
        ),
      ),
    );
}

export type ReceivedThanksItem = {
  id: number;
  userId: string;
  username: string;
  profileImageUrl: string | null;
  presetKey: FriendThanksPresetKey;
  body: string | null;
  createdAt: Date;
  readAt: Date | null;
};

export type SentThanksItem = Omit<ReceivedThanksItem, "readAt">;

export function friendThanksRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async listMine(): Promise<{
      received: ReceivedThanksItem[];
      sent: SentThanksItem[];
    }> {
      const [received, sent] = await db.batch([
        db
          .select({
            id: friendThanks.id,
            userId: friendThanks.senderId,
            username: users.username,
            profileImageUrl: users.profileImageUrl,
            presetKey: friendThanks.presetKey,
            body: friendThanks.body,
            createdAt: friendThanks.createdAt,
            readAt: friendThanks.readAt,
          })
          .from(friendThanks)
          .innerJoin(users, eq(users.id, friendThanks.senderId))
          .where(
            and(
              eq(friendThanks.recipientId, currentUserId),
              isNull(friendThanks.deletedAt),
            ),
          )
          .orderBy(desc(friendThanks.createdAt)),
        db
          .select({
            id: friendThanks.id,
            userId: friendThanks.recipientId,
            username: users.username,
            profileImageUrl: users.profileImageUrl,
            presetKey: friendThanks.presetKey,
            body: friendThanks.body,
            createdAt: friendThanks.createdAt,
          })
          .from(friendThanks)
          .innerJoin(users, eq(users.id, friendThanks.recipientId))
          .where(
            and(
              eq(friendThanks.senderId, currentUserId),
              isNull(friendThanks.deletedAt),
            ),
          )
          .orderBy(desc(friendThanks.createdAt)),
      ]);
      return { received, sent };
    },

    async send(
      friendId: string,
      input: { presetKey: FriendThanksPresetKey; body: string | null },
    ): Promise<SentThanksItem> {
      const now = new Date();
      const { start, end } = jstDayRange(now);
      const inserted = await db.run(sql`
        INSERT INTO ${friendThanks} (
          sender_id, recipient_id, preset_key, body, created_at
        )
        SELECT ${currentUserId}, ${friendId}, ${input.presetKey},
          ${input.body}, ${toUnixSeconds(now)}
        WHERE EXISTS (
          SELECT 1 FROM ${friends}
          WHERE user_id = ${currentUserId} AND friend_id = ${friendId}
        ) AND NOT EXISTS (
          SELECT 1 FROM ${friendThanks}
          WHERE sender_id = ${currentUserId}
            AND recipient_id = ${friendId}
            AND created_at >= ${toUnixSeconds(start)}
            AND created_at < ${toUnixSeconds(end)}
        )
      `);
      if (inserted.meta.changes === 0) {
        const isFriend = await db.query.friends.findFirst({
          where: (t, { and: and_, eq: eq_ }) =>
            and_(eq_(t.userId, currentUserId), eq_(t.friendId, friendId)),
          columns: { id: true },
        });
        if (!isFriend) throw new NotFriendError(friendId);
        throw new FriendThanksDailyLimitError(friendId);
      }
      const created = await db
        .select({
          id: friendThanks.id,
          userId: friendThanks.recipientId,
          username: users.username,
          profileImageUrl: users.profileImageUrl,
          presetKey: friendThanks.presetKey,
          body: friendThanks.body,
          createdAt: friendThanks.createdAt,
        })
        .from(friendThanks)
        .innerJoin(users, eq(users.id, friendThanks.recipientId))
        .where(
          and(
            eq(friendThanks.senderId, currentUserId),
            eq(friendThanks.recipientId, friendId),
          ),
        )
        .orderBy(desc(friendThanks.id));
      if (!created[0]) throw new Error("お礼の送信に失敗しました");
      return created[0];
    },

    async remove(thanksId: number): Promise<void> {
      const updated = await db
        .update(friendThanks)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(friendThanks.id, thanksId),
            eq(friendThanks.senderId, currentUserId),
            isNull(friendThanks.deletedAt),
          ),
        )
        .returning({ id: friendThanks.id });
      if (updated.length === 0) {
        throw new FriendThanksNotFoundError(thanksId);
      }
    },

    async markReceivedRead(friendId?: string): Promise<void> {
      await db
        .update(friendThanks)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(friendThanks.recipientId, currentUserId),
            friendId ? eq(friendThanks.senderId, friendId) : undefined,
            isNull(friendThanks.readAt),
            isNull(friendThanks.deletedAt),
          ),
        );
    },
  };
}
