import {
  and,
  desc,
  eq,
  exists,
  inArray,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import {
  users,
  friends,
  friendRequests,
  friendNotes,
  blocks,
  activities,
  annictWorks,
} from "@/db/schema";
import type { Friend } from "@/db/schema";
import { currentAnnictSeason } from "@/lib/annict/client";
import { UserBlockedError, usersRepository } from "../users/repository";
import {
  countMeetingRecords,
  createInitialExchangeRecords,
  createReunionRecords,
  deleteExchangeRecordsBetween,
} from "../exchange-records/repository";
import { deleteFriendThanksBetween } from "../friend-thanks/repository";

export class FriendNotFoundError extends Error {
  constructor(friendId: string) {
    super(`ユーザーが見つかりません: ${friendId}`);
    this.name = "FriendNotFoundError";
  }
}

export type FriendWithUser = {
  friendId: string;
  createdAt: Date;
  source: "qr" | "request" | null;
  username: string;
  bio: string | null;
  favoriteQuote: string | null;
  profileImageUrl: string | null;
};

export type FriendNote = {
  body: string;
  updatedAt: Date;
};

const FRIEND_UPDATE_ACTIVITY_TYPES = [
  "watch_status",
  "favorite_added",
] as const;

export const FRIEND_UPDATES_LIMIT = 10;

export type FriendUpdateActivityRow = {
  id: number;
  type: (typeof FRIEND_UPDATE_ACTIVITY_TYPES)[number];
  meta: string | null;
  createdAt: Date;
  work: {
    annictWorkId: number;
    title: string;
    titleEn: string | null;
  } | null;
};

export function friendsRepository(
  db: DrizzleDb,
  currentUserId: string,
  avatars?: R2Bucket,
) {
  async function assertFriend(friendId: string): Promise<void> {
    const row = await db.query.friends.findFirst({
      where: (t, { and: and_, eq: eq_ }) =>
        and_(eq_(t.userId, currentUserId), eq_(t.friendId, friendId)),
      columns: { id: true },
    });
    if (!row) throw new FriendNotFoundError(friendId);
  }

  return {
    async getMyFriends(): Promise<FriendWithUser[]> {
      const rows = await db
        .select({
          friendId: friends.friendId,
          createdAt: friends.createdAt,
          source: friends.source,
          username: users.username,
          bio: users.bio,
          favoriteQuote: users.favoriteQuote,
          profileImageUrl: users.profileImageUrl,
        })
        .from(friends)
        .innerJoin(users, eq(friends.friendId, users.id))
        .where(
          and(
            eq(friends.userId, currentUserId),
            notExists(
              db
                .select({ one: sql`1` })
                .from(blocks)
                .where(
                  or(
                    and(
                      eq(blocks.blockerId, currentUserId),
                      eq(blocks.blockedId, friends.friendId),
                    ),
                    and(
                      eq(blocks.blockerId, friends.friendId),
                      eq(blocks.blockedId, currentUserId),
                    ),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(friends.createdAt));
      return rows;
    },

    async addFriend(
      friendId: string,
      metAt?: Date,
    ): Promise<Friend & { meetingCount: number; recordId: number | null }> {
      if (friendId === currentUserId) {
        throw new Error("自分自身をフレンドに追加することはできません");
      }
      const target = await db.query.users.findFirst({
        where: eq(users.id, friendId),
      });
      if (!target) {
        throw new FriendNotFoundError(friendId);
      }
      if (await usersRepository(db, currentUserId).isBlockedWith(friendId)) {
        throw new UserBlockedError(friendId);
      }
      const now = new Date();
      const results = await db.batch([
        db
          .insert(friends)
          .values({
            userId: currentUserId,
            friendId,
            source: "qr",
            createdAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: friends.id }),
        db
          .insert(friends)
          .values({
            userId: friendId,
            friendId: currentUserId,
            source: "qr",
            createdAt: now,
          })
          .onConflictDoNothing(),
        db
          .delete(friendRequests)
          .where(
            or(
              and(
                eq(friendRequests.requesterId, currentUserId),
                eq(friendRequests.addresseeId, friendId),
              ),
              and(
                eq(friendRequests.requesterId, friendId),
                eq(friendRequests.addresseeId, currentUserId),
              ),
            ),
          ),
      ]);
      const exchangeMetAt = metAt ?? now;
      const becameFriend = results[0].length > 0;
      let recordId: number | null = null;
      if (becameFriend) {
        const records = await createInitialExchangeRecords({
          db,
          avatars: avatars ?? null,
          userA: currentUserId,
          userB: friendId,
          source: "qr",
          metAt: exchangeMetAt,
        });
        recordId = records.forA.id;
      } else {
        const existing = await db.query.friends.findFirst({
          where: (t, { and: and_, eq: eq_ }) =>
            and_(eq_(t.userId, currentUserId), eq_(t.friendId, friendId)),
          columns: { id: true },
        });
        if (existing) {
          const records = await createReunionRecords({
            db,
            avatars: avatars ?? null,
            userA: currentUserId,
            userB: friendId,
            metAt: exchangeMetAt,
          });
          recordId = records.forA.id;
        }
      }
      const created = await db.query.friends.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.friendId, friendId)),
      });
      if (!created) throw new Error("フレンド追加に失敗しました");
      const meetingCount = await countMeetingRecords(
        db,
        currentUserId,
        friendId,
      );
      return { ...created, meetingCount, recordId };
    },

    async removeFriend(friendId: string): Promise<void> {
      await db.batch([
        db
          .delete(friends)
          .where(
            and(
              eq(friends.userId, currentUserId),
              eq(friends.friendId, friendId),
            ),
          ),
        db
          .delete(friends)
          .where(
            and(
              eq(friends.userId, friendId),
              eq(friends.friendId, currentUserId),
            ),
          ),
        db
          .delete(friendNotes)
          .where(
            and(
              eq(friendNotes.ownerId, currentUserId),
              eq(friendNotes.friendId, friendId),
            ),
          ),
        db
          .delete(friendNotes)
          .where(
            and(
              eq(friendNotes.ownerId, friendId),
              eq(friendNotes.friendId, currentUserId),
            ),
          ),
        deleteExchangeRecordsBetween(db, currentUserId, friendId),
        deleteFriendThanksBetween(db, currentUserId, friendId),
      ]);
    },

    async getFriendNote(friendId: string): Promise<FriendNote | null> {
      await assertFriend(friendId);
      const row = await db.query.friendNotes.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.ownerId, currentUserId), eq_(t.friendId, friendId)),
        columns: { body: true, updatedAt: true },
      });
      return row ?? null;
    },

    async putFriendNote(
      friendId: string,
      body: string,
    ): Promise<FriendNote | null> {
      await assertFriend(friendId);
      if (body.trim() === "") {
        await db
          .delete(friendNotes)
          .where(
            and(
              eq(friendNotes.ownerId, currentUserId),
              eq(friendNotes.friendId, friendId),
            ),
          );
        return null;
      }
      const now = new Date();
      await db
        .insert(friendNotes)
        .values({ ownerId: currentUserId, friendId, body, updatedAt: now })
        .onConflictDoUpdate({
          target: [friendNotes.ownerId, friendNotes.friendId],
          set: { body, updatedAt: now },
        });
      return { body, updatedAt: now };
    },

    async getFriendUpdates(friendId: string): Promise<{
      friendIsPublic: boolean;
      items: FriendUpdateActivityRow[];
    }> {
      const friendRow = await db.query.friends.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.friendId, friendId)),
        columns: { id: true },
      });
      if (!friendRow) throw new FriendNotFoundError(friendId);
      if (await usersRepository(db, currentUserId).isBlockedWith(friendId)) {
        throw new FriendNotFoundError(friendId);
      }

      const target = await db.query.users.findFirst({
        where: eq(users.id, friendId),
        columns: { isPublic: true },
      });
      if (!target?.isPublic) {
        return { friendIsPublic: false, items: [] };
      }

      const season = currentAnnictSeason();
      const alternateSeason = season.replace(/-autumn$/, "-fall");
      const rows = await db
        .select({
          id: activities.id,
          type: activities.type,
          meta: activities.meta,
          createdAt: activities.createdAt,
          workAnnictWorkId: annictWorks.annictWorkId,
          workTitle: annictWorks.title,
          workTitleEn: annictWorks.titleEn,
        })
        .from(activities)
        .leftJoin(
          annictWorks,
          eq(activities.annictWorkId, annictWorks.annictWorkId),
        )
        .where(
          and(
            eq(activities.userId, friendId),
            or(
              eq(activities.type, "favorite_added"),
              and(
                eq(activities.type, "watch_status"),
                inArray(annictWorks.seasonName, [season, alternateSeason]),
              ),
            ),
            exists(
              db
                .select({ one: sql`1` })
                .from(users)
                .where(and(eq(users.id, friendId), eq(users.isPublic, true))),
            ),
            exists(
              db
                .select({ one: sql`1` })
                .from(friends)
                .where(
                  and(
                    eq(friends.userId, currentUserId),
                    eq(friends.friendId, friendId),
                  ),
                ),
            ),
            notExists(
              db
                .select({ one: sql`1` })
                .from(blocks)
                .where(
                  or(
                    and(
                      eq(blocks.blockerId, currentUserId),
                      eq(blocks.blockedId, friendId),
                    ),
                    and(
                      eq(blocks.blockerId, friendId),
                      eq(blocks.blockedId, currentUserId),
                    ),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(activities.id))
        .limit(FRIEND_UPDATES_LIMIT);

      return {
        friendIsPublic: true,
        items: rows.map((row) => ({
          id: row.id,
          type: row.type as FriendUpdateActivityRow["type"],
          meta: row.meta,
          createdAt: row.createdAt,
          work:
            row.workAnnictWorkId === null
              ? null
              : {
                  annictWorkId: row.workAnnictWorkId,
                  title: row.workTitle ?? "",
                  titleEn: row.workTitleEn,
                },
        })),
      };
    },
  };
}
