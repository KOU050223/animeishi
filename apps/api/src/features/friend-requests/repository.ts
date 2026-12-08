import { and, desc, eq, notExists, or, sql } from "drizzle-orm";
import type { SQLWrapper } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { users, friends, friendRequests, blocks } from "@/db/schema";
import type { FriendRequest } from "@/db/schema";
import {
  UserBlockedError,
  UserNotFoundError,
  usersRepository,
} from "../users/repository";
import { createInitialExchangeRecords } from "../exchange-records/repository";

export class AlreadyFriendsError extends Error {
  constructor(userId: string) {
    super(`すでにフレンドです: ${userId}`);
    this.name = "AlreadyFriendsError";
  }
}

export class FriendRequestNotFoundError extends Error {
  constructor(requestId: number) {
    super(`フレンド申請が見つかりません: ${requestId}`);
    this.name = "FriendRequestNotFoundError";
  }
}

export type FriendRequestWithUser = {
  id: number;
  userId: string;
  createdAt: Date;
  username: string;
  bio: string | null;
  favoriteQuote: string | null;
  profileImageUrl: string | null;
};

export type SendFriendRequestResult =
  | { status: "pending"; request: FriendRequest }
  | { status: "accepted"; request: null };

export function friendRequestsRepository(
  db: DrizzleDb,
  currentUserId: string,
  avatars?: R2Bucket,
) {
  function notBlockedWith(counterparty: SQLWrapper) {
    return notExists(
      db
        .select({ one: sql`1` })
        .from(blocks)
        .where(
          or(
            and(
              eq(blocks.blockerId, currentUserId),
              eq(blocks.blockedId, counterparty),
            ),
            and(
              eq(blocks.blockerId, counterparty),
              eq(blocks.blockedId, currentUserId),
            ),
          ),
        ),
    );
  }

  function deleteRequestsBetween(userA: string, userB: string) {
    return db
      .delete(friendRequests)
      .where(
        or(
          and(
            eq(friendRequests.requesterId, userA),
            eq(friendRequests.addresseeId, userB),
          ),
          and(
            eq(friendRequests.requesterId, userB),
            eq(friendRequests.addresseeId, userA),
          ),
        ),
      );
  }

  async function createFriendsAndClearRequests(otherUserId: string) {
    const now = new Date();
    const results = await db.batch([
      db
        .insert(friends)
        .values({
          userId: currentUserId,
          friendId: otherUserId,
          source: "request",
          createdAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: friends.id }),
      db
        .insert(friends)
        .values({
          userId: otherUserId,
          friendId: currentUserId,
          source: "request",
          createdAt: now,
        })
        .onConflictDoNothing(),
      deleteRequestsBetween(currentUserId, otherUserId),
    ]);
    if (results[0].length > 0) {
      await createInitialExchangeRecords({
        db,
        avatars: avatars ?? null,
        userA: currentUserId,
        userB: otherUserId,
        source: "request",
        metAt: now,
      });
    }
  }

  return {
    async listReceived(): Promise<FriendRequestWithUser[]> {
      return db
        .select({
          id: friendRequests.id,
          userId: friendRequests.requesterId,
          createdAt: friendRequests.createdAt,
          username: users.username,
          bio: users.bio,
          favoriteQuote: users.favoriteQuote,
          profileImageUrl: users.profileImageUrl,
        })
        .from(friendRequests)
        .innerJoin(users, eq(friendRequests.requesterId, users.id))
        .where(
          and(
            eq(friendRequests.addresseeId, currentUserId),
            notBlockedWith(friendRequests.requesterId),
          ),
        )
        .orderBy(desc(friendRequests.createdAt));
    },

    async listSent(): Promise<FriendRequestWithUser[]> {
      return db
        .select({
          id: friendRequests.id,
          userId: friendRequests.addresseeId,
          createdAt: friendRequests.createdAt,
          username: users.username,
          bio: users.bio,
          favoriteQuote: users.favoriteQuote,
          profileImageUrl: users.profileImageUrl,
        })
        .from(friendRequests)
        .innerJoin(users, eq(friendRequests.addresseeId, users.id))
        .where(
          and(
            eq(friendRequests.requesterId, currentUserId),
            notBlockedWith(friendRequests.addresseeId),
          ),
        )
        .orderBy(desc(friendRequests.createdAt));
    },

    async sendRequest(addresseeId: string): Promise<SendFriendRequestResult> {
      if (addresseeId === currentUserId) {
        throw new Error("自分自身にフレンド申請を送ることはできません");
      }
      const target = await db.query.users.findFirst({
        where: eq(users.id, addresseeId),
      });
      if (!target) {
        throw new UserNotFoundError(addresseeId);
      }
      if (await usersRepository(db, currentUserId).isBlockedWith(addresseeId)) {
        throw new UserBlockedError(addresseeId);
      }
      const alreadyFriend = await db.query.friends.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.friendId, addresseeId)),
        columns: { id: true },
      });
      if (alreadyFriend) {
        throw new AlreadyFriendsError(addresseeId);
      }

      const now = new Date();
      const reverse = await db.query.friendRequests.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(
            eq_(t.requesterId, addresseeId),
            eq_(t.addresseeId, currentUserId),
          ),
      });
      if (reverse) {
        await createFriendsAndClearRequests(addresseeId);
        return { status: "accepted", request: null };
      }

      await db
        .insert(friendRequests)
        .values({ requesterId: currentUserId, addresseeId, createdAt: now })
        .onConflictDoNothing();
      const request = await db.query.friendRequests.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(
            eq_(t.requesterId, currentUserId),
            eq_(t.addresseeId, addresseeId),
          ),
      });
      if (!request) throw new Error("フレンド申請に失敗しました");
      return { status: "pending", request };
    },

    async accept(requestId: number): Promise<void> {
      const request = await db.query.friendRequests.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.id, requestId), eq_(t.addresseeId, currentUserId)),
      });
      if (!request) {
        throw new FriendRequestNotFoundError(requestId);
      }
      if (
        await usersRepository(db, currentUserId).isBlockedWith(
          request.requesterId,
        )
      ) {
        throw new UserBlockedError(request.requesterId);
      }
      await createFriendsAndClearRequests(request.requesterId);
    },

    async deleteRequest(requestId: number): Promise<void> {
      const deleted = await db
        .delete(friendRequests)
        .where(
          and(
            eq(friendRequests.id, requestId),
            or(
              eq(friendRequests.addresseeId, currentUserId),
              eq(friendRequests.requesterId, currentUserId),
            ),
          ),
        )
        .returning({ id: friendRequests.id });
      if (deleted.length === 0) {
        throw new FriendRequestNotFoundError(requestId);
      }
    },
  };
}
