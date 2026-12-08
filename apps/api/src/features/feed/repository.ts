import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lt,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { activities, annictWorks, blocks, friends, users } from "@/db/schema";
import type { ActivityType } from "@/db/schema";

export type RecordActivityInput = {
  type: ActivityType;
  annictWorkId?: number;
  meta?: Record<string, unknown>;
};

export type FeedItemRow = {
  id: number;
  type: ActivityType;
  meta: string | null;
  createdAt: Date;
  actor: {
    userId: string;
    username: string;
    profileImageUrl: string | null;
  };
  work: {
    annictWorkId: number;
    title: string;
    titleEn: string | null;
  } | null;
};

type WatchStoryItemRow = {
  id: number;
  meta: string | null;
  createdAt: Date;
  work: {
    annictWorkId: number;
    title: string;
    titleEn: string | null;
  } | null;
};

export type WatchStoryFriendRow = {
  actor: {
    userId: string;
    username: string;
    profileImageUrl: string | null;
  };
  items: WatchStoryItemRow[];
};

const STORY_MAX_FRIENDS = 20;
const STORY_MAX_ITEMS_PER_FRIEND = 20;

export function feedRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async recordActivity(input: RecordActivityInput): Promise<void> {
      await db.insert(activities).values({
        userId: currentUserId,
        type: input.type,
        annictWorkId: input.annictWorkId ?? null,
        meta: input.meta ? JSON.stringify(input.meta) : null,
        createdAt: new Date(),
      });
    },

    async getFriendsFeed(opts: {
      cursor?: number | undefined;
      limit: number;
    }): Promise<FeedItemRow[]> {
      const friendIds = db
        .select({ friendId: friends.friendId })
        .from(friends)
        .where(eq(friends.userId, currentUserId));

      const rows = await db
        .select({
          id: activities.id,
          type: activities.type,
          meta: activities.meta,
          createdAt: activities.createdAt,
          actorUserId: users.id,
          actorUsername: users.username,
          actorProfileImageUrl: users.profileImageUrl,
          workAnnictWorkId: annictWorks.annictWorkId,
          workTitle: annictWorks.title,
          workTitleEn: annictWorks.titleEn,
        })
        .from(activities)
        .innerJoin(users, eq(activities.userId, users.id))
        .leftJoin(
          annictWorks,
          eq(activities.annictWorkId, annictWorks.annictWorkId),
        )
        .where(
          and(
            inArray(activities.userId, friendIds),
            eq(users.isPublic, true),
            notExists(
              db
                .select({ one: sql`1` })
                .from(blocks)
                .where(
                  or(
                    and(
                      eq(blocks.blockerId, currentUserId),
                      eq(blocks.blockedId, activities.userId),
                    ),
                    and(
                      eq(blocks.blockerId, activities.userId),
                      eq(blocks.blockedId, currentUserId),
                    ),
                  ),
                ),
            ),
            opts.cursor !== undefined
              ? lt(activities.id, opts.cursor)
              : undefined,
          ),
        )
        .orderBy(desc(activities.id))
        .limit(opts.limit + 1);

      return rows.map((row) => ({
        id: row.id,
        type: row.type,
        meta: row.meta,
        createdAt: row.createdAt,
        actor: {
          userId: row.actorUserId,
          username: row.actorUsername,
          profileImageUrl: row.actorProfileImageUrl,
        },
        work:
          row.workAnnictWorkId === null
            ? null
            : {
                annictWorkId: row.workAnnictWorkId,
                title: row.workTitle ?? "",
                titleEn: row.workTitleEn,
              },
      }));
    },

    async getFriendsWatchStories(opts: {
      since: Date;
    }): Promise<WatchStoryFriendRow[]> {
      const friendIds = db
        .select({ friendId: friends.friendId })
        .from(friends)
        .where(eq(friends.userId, currentUserId));

      const notBlocked = notExists(
        db
          .select({ one: sql`1` })
          .from(blocks)
          .where(
            or(
              and(
                eq(blocks.blockerId, currentUserId),
                eq(blocks.blockedId, activities.userId),
              ),
              and(
                eq(blocks.blockerId, activities.userId),
                eq(blocks.blockedId, currentUserId),
              ),
            ),
          ),
      );

      const activeFriends = await db
        .select({ userId: activities.userId })
        .from(activities)
        .innerJoin(users, eq(activities.userId, users.id))
        .where(
          and(
            inArray(activities.userId, friendIds),
            eq(users.isPublic, true),
            notBlocked,
            eq(activities.type, "watch_status"),
            gte(activities.createdAt, opts.since),
          ),
        )
        .groupBy(activities.userId)
        .orderBy(desc(sql`max(${activities.createdAt})`))
        .limit(STORY_MAX_FRIENDS);

      if (activeFriends.length === 0) return [];
      const friendIdList = activeFriends.map((row) => row.userId);

      const ranked = db
        .select({
          id: activities.id,
          meta: activities.meta,
          createdAt: activities.createdAt,
          // 副問い合わせでは列名で参照されるため、activities.id と衝突する
          // users.id には明示的な別名を付ける
          actorUserId: sql<string>`${users.id}`.as("actor_user_id"),
          actorUsername: users.username,
          actorProfileImageUrl: users.profileImageUrl,
          workAnnictWorkId: annictWorks.annictWorkId,
          workTitle: annictWorks.title,
          workTitleEn: annictWorks.titleEn,
          rn: sql<number>`row_number() over (partition by ${activities.userId} order by ${activities.id} desc)`.as(
            "rn",
          ),
        })
        .from(activities)
        .innerJoin(users, eq(activities.userId, users.id))
        .leftJoin(
          annictWorks,
          eq(activities.annictWorkId, annictWorks.annictWorkId),
        )
        .where(
          and(
            inArray(activities.userId, friendIdList),
            eq(users.isPublic, true),
            notBlocked,
            eq(activities.type, "watch_status"),
            gte(activities.createdAt, opts.since),
          ),
        )
        .as("ranked");

      const rows = await db
        .select()
        .from(ranked)
        .where(lte(ranked.rn, STORY_MAX_ITEMS_PER_FRIEND))
        .orderBy(desc(ranked.id));

      const grouped = new Map<string, WatchStoryFriendRow>();
      for (const row of rows) {
        let entry = grouped.get(row.actorUserId);
        if (!entry) {
          entry = {
            actor: {
              userId: row.actorUserId,
              username: row.actorUsername,
              profileImageUrl: row.actorProfileImageUrl,
            },
            items: [],
          };
          grouped.set(row.actorUserId, entry);
        }
        entry.items.push({
          id: row.id,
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
        });
      }

      return activeFriends
        .map(({ userId }) => grouped.get(userId))
        .filter((entry): entry is WatchStoryFriendRow => entry !== undefined)
        .map((entry) => ({ ...entry, items: entry.items.reverse() }));
    },
  };
}
