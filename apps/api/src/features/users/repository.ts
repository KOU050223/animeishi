import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import {
  users,
  deletedUsers,
  deletionFeedbacks,
  watchHistory,
  favorites,
  friends,
  friendRequests,
  friendNotes,
  userGenres,
  tierLists,
  workLists,
  reports,
  blocks,
  userLikes,
} from "@api/db/schema";
import type { User, NewUser, Report, TierListKind } from "@api/db/schema";
import { deleteExchangeRecordsBetween } from "../exchange-records/repository";
import { deleteFriendThanksBetween } from "../friend-thanks/repository";
import { notBlockedBetween } from "./blockConditions";
import { toUnixSeconds } from "@api/db/unixSeconds";

export class HandleTakenError extends Error {
  constructor(handle: string) {
    super(`ハンドルがすでに使われています: ${handle}`);
    this.name = "HandleTakenError";
  }
}

function isHandleUniqueViolation(e: unknown): boolean {
  const texts = [
    e instanceof Error ? e.message : "",
    e instanceof Error && e.cause instanceof Error ? e.cause.message : "",
  ];
  return texts.some(
    (t) => t.includes("UNIQUE constraint") && t.includes("handle"),
  );
}

export class UserNotFoundError extends Error {
  constructor(userId: string) {
    super(`ユーザーが見つかりません: ${userId}`);
    this.name = "UserNotFoundError";
  }
}

export class ReportRateLimitError extends Error {
  constructor(
    readonly kind: "duplicate_target" | "hourly_limit",
    readonly retryAfterSeconds: number,
  ) {
    super(
      kind === "duplicate_target"
        ? "同じユーザーへの通報は24時間に1回までです"
        : "通報の送信回数が上限に達しました。しばらくしてから再度お試しください",
    );
    this.name = "ReportRateLimitError";
  }
}

export class ReportTargetGoneError extends Error {
  constructor() {
    super("通報対象が見つかりません");
    this.name = "ReportTargetGoneError";
  }
}

/** D1 / SQLite の FK 違反エラー判定。cause に包まれている場合もあるため両方見る。 */
export function isForeignKeyViolation(e: unknown): boolean {
  const texts = [
    e instanceof Error ? e.message : "",
    e instanceof Error && e.cause instanceof Error ? e.cause.message : "",
  ];
  return texts.some((t) => t.includes("FOREIGN KEY constraint failed"));
}

export class DeletedUserError extends Error {
  constructor(userId: string) {
    super(`削除済みユーザーです: ${userId}`);
    this.name = "DeletedUserError";
  }
}

export class UserBlockedError extends Error {
  constructor(userId: string) {
    super(`このユーザーには操作できません: ${userId}`);
    this.name = "UserBlockedError";
  }
}

export type BlockedUser = {
  blockedId: string;
  createdAt: Date;
  username: string;
  profileImageUrl: string | null;
};

const REPORT_SAME_TARGET_WINDOW_MS = 24 * 60 * 60 * 1000;
const REPORT_HOURLY_WINDOW_MS = 60 * 60 * 1000;
const REPORT_HOURLY_LIMIT = 10;

type ReportTarget =
  | { kind: "user" }
  | { kind: "work_list"; id: number }
  | { kind: "tier_list"; id: number; tierListKind: TierListKind };

export type { ReportTarget };

export type PublicUsersSort = "likes" | "new";

export type PublicUserSummary = {
  id: string;
  username: string;
  profileImageUrl: string | null;
  bio: string | null;
  favoriteQuote: string | null;
  genres: string[];
  likeCount: number;
  likedByMe: boolean;
  /** 名刺が全体公開なら、ひろばの一覧に名刺画像を出してよい */
  meishiPublic: boolean;
  createdAt: Date;
};

type PublicUserRow = Omit<PublicUserSummary, "genres">;

async function withGenres(
  db: DrizzleDb,
  items: PublicUserRow[],
): Promise<PublicUserSummary[]> {
  if (items.length === 0) return [];
  const genreRows = await db
    .select({ userId: userGenres.userId, genre: userGenres.genre })
    .from(userGenres)
    .where(
      inArray(
        userGenres.userId,
        items.map((item) => item.id),
      ),
    )
    .orderBy(userGenres.genre);
  const genresByUser = new Map<string, string[]>();
  for (const row of genreRows) {
    const list = genresByUser.get(row.userId);
    if (list) list.push(row.genre);
    else genresByUser.set(row.userId, [row.genre]);
  }
  return items.map((item) => ({
    ...item,
    genres: genresByUser.get(item.id) ?? [],
  }));
}

function reportDedupCondition(
  reporterId: string,
  targetUserId: string,
  target: ReportTarget,
) {
  switch (target.kind) {
    case "work_list":
      return and(
        eq(reports.reporterId, reporterId),
        eq(reports.reportedWorkListId, target.id),
      );
    case "tier_list":
      return and(
        eq(reports.reporterId, reporterId),
        eq(reports.reportedTierListId, target.id),
      );
    case "user":
      return and(
        eq(reports.reporterId, reporterId),
        eq(reports.reportedUserId, targetUserId),
        isNull(reports.reportedWorkListId),
        isNull(reports.reportedTierListId),
        isNull(reports.reportedTierListKind),
      );
  }
}

async function buildReportRateLimitError(
  db: DrizzleDb,
  reporterId: string,
  targetUserId: string,
  nowMs: number,
  target: ReportTarget,
): Promise<ReportRateLimitError> {
  const lastSameTarget = await db.query.reports.findFirst({
    where: and(
      reportDedupCondition(reporterId, targetUserId, target),
      gt(reports.createdAt, new Date(nowMs - REPORT_SAME_TARGET_WINDOW_MS)),
    ),
    orderBy: (t, { desc: desc_ }) => desc_(t.createdAt),
    columns: { createdAt: true },
  });
  if (lastSameTarget) {
    const waitMs =
      lastSameTarget.createdAt.getTime() + REPORT_SAME_TARGET_WINDOW_MS - nowMs;
    return new ReportRateLimitError(
      "duplicate_target",
      Math.max(1, Math.ceil(waitMs / 1000)),
    );
  }

  const limitNewest = await db.query.reports.findFirst({
    where: (t, { and: and_, eq: eq_, gt: gt_ }) =>
      and_(
        eq_(t.reporterId, reporterId),
        gt_(t.createdAt, new Date(nowMs - REPORT_HOURLY_WINDOW_MS)),
      ),
    orderBy: (t, { desc: desc_ }) => desc_(t.createdAt),
    offset: REPORT_HOURLY_LIMIT - 1,
    columns: { createdAt: true },
  });
  const waitMs = limitNewest
    ? limitNewest.createdAt.getTime() + REPORT_HOURLY_WINDOW_MS - nowMs
    : REPORT_HOURLY_WINDOW_MS;
  return new ReportRateLimitError(
    "hourly_limit",
    Math.max(1, Math.ceil(waitMs / 1000)),
  );
}

export async function findUserById(
  db: DrizzleDb,
  userId: string,
): Promise<User | undefined> {
  return db.query.users.findFirst({
    where: eq(users.id, userId),
  });
}

export async function findUserByHandle(
  db: DrizzleDb,
  handle: string,
): Promise<User | undefined> {
  return db.query.users.findFirst({
    where: sql`lower(${users.handle}) = ${handle.toLowerCase()}`,
  });
}

export async function findUserGenres(
  db: DrizzleDb,
  userId: string,
): Promise<string[]> {
  const rows = await db.query.userGenres.findMany({
    where: eq(userGenres.userId, userId),
  });
  return rows.map((r) => r.genre);
}

export async function recordAnonymousDeletionFeedback(
  db: DrizzleDb,
  input: {
    reasons: string[];
    freeText?: string | undefined;
  },
): Promise<void> {
  await db.insert(deletionFeedbacks).values({
    reasons: JSON.stringify(input.reasons),
    freeText: input.freeText ?? null,
    createdAt: new Date(),
  });
}

export function usersRepository(db: DrizzleDb, currentUserId: string) {
  async function readMyProfileOrThrow(): Promise<User> {
    const updated = await db.query.users.findFirst({
      where: eq(users.id, currentUserId),
    });
    if (!updated) {
      const tombstoned = await db.query.deletedUsers.findFirst({
        where: eq(deletedUsers.userId, currentUserId),
        columns: { userId: true },
      });
      if (tombstoned) throw new DeletedUserError(currentUserId);
      throw new Error("ユーザーの更新に失敗しました");
    }
    return updated;
  }

  return {
    async getMyProfile(): Promise<User | undefined> {
      return db.query.users.findFirst({
        where: eq(users.id, currentUserId),
      });
    },

    async isHandleTaken(handle: string): Promise<boolean> {
      const row = await db.query.users.findFirst({
        where: and(
          sql`lower(${users.handle}) = ${handle}`,
          sql`${users.id} <> ${currentUserId}`,
        ),
        columns: { id: true },
      });
      return row !== undefined;
    },

    async upsertMyProfile(
      data: Omit<
        NewUser,
        | "id"
        | "createdAt"
        | "updatedAt"
        | "basicVisibility"
        | "meishiVisibility"
        | "achievementsVisibility"
        | "watchHistoryVisibility"
        | "oshiVisibility"
      >,
    ): Promise<User> {
      const now = toUnixSeconds();
      const updateFragments = [sql`updated_at = excluded.updated_at`];
      if (data.username !== undefined) {
        updateFragments.push(sql`username = excluded.username`);
      }
      if (data.handle !== undefined) {
        updateFragments.push(sql`handle = excluded.handle`);
      }
      if (data.bio !== undefined) {
        updateFragments.push(sql`bio = excluded.bio`);
      }
      if (data.favoriteQuote !== undefined) {
        updateFragments.push(sql`favorite_quote = excluded.favorite_quote`);
      }
      if (data.profileImageUrl !== undefined) {
        updateFragments.push(
          sql`profile_image_url = excluded.profile_image_url`,
        );
      }
      try {
        await db.run(sql`
          INSERT INTO ${users} (
            id, username, handle, bio, favorite_quote,
            profile_image_url, created_at, updated_at
          )
          SELECT
            ${currentUserId}, ${data.username ?? null}, ${data.handle ?? null},
            ${data.bio ?? null}, ${data.favoriteQuote ?? null},
            ${data.profileImageUrl ?? null}, ${now}, ${now}
          WHERE NOT EXISTS (
            SELECT 1 FROM ${deletedUsers}
            WHERE ${deletedUsers.userId} = ${currentUserId}
          )
          ON CONFLICT(id) DO UPDATE SET
            ${sql.join(updateFragments, sql`, `)}
        `);
      } catch (e) {
        const handle = data.handle;
        if (typeof handle === "string" && isHandleUniqueViolation(e)) {
          throw new HandleTakenError(handle);
        }
        throw e;
      }
      return readMyProfileOrThrow();
    },

    async setMyProfileVisibility(input: {
      [
        K in
          | "basicVisibility"
          | "meishiVisibility"
          | "achievementsVisibility"
          | "watchHistoryVisibility"
          | "oshiVisibility"
      ]?: User[K] | undefined;
    }): Promise<User> {
      const visibility = Object.fromEntries(
        Object.entries(input).filter(([, value]) => value !== undefined),
      ) as Partial<Pick<User, keyof typeof input>>;
      const columns = Object.entries(visibility).map(([key, value]) => ({
        name: sql.identifier(users[key as keyof typeof visibility].name),
        value,
      }));
      const now = toUnixSeconds();
      // 行がまだ無い（プロフィール未登録）ならユーザー ID を仮の名前にして作る。
      // 退会処理と競合しても行を作り直さないよう、退会済みの判定は同じ文で行う
      await db.run(sql`
        INSERT INTO ${users} (
          id, username, ${sql.join(
            columns.map((c) => c.name),
            sql`, `,
          )}, created_at, updated_at
        )
        SELECT
          ${currentUserId}, ${currentUserId}, ${sql.join(
            columns.map((c) => sql`${c.value}`),
            sql`, `,
          )}, ${now}, ${now}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${deletedUsers}
          WHERE ${deletedUsers.userId} = ${currentUserId}
        )
        ON CONFLICT(id) DO UPDATE SET ${sql.join(
          columns.map((c) => sql`${c.name} = excluded.${c.name}`),
          sql`, `,
        )}, updated_at = excluded.updated_at
      `);
      return readMyProfileOrThrow();
    },

    async getMyDeletedAt(): Promise<Date | undefined> {
      const row = await db.query.deletedUsers.findFirst({
        where: eq(deletedUsers.userId, currentUserId),
        columns: { deletedAt: true },
      });
      return row?.deletedAt;
    },

    async getMyAuthState(): Promise<{
      userExists: boolean;
      deletedAt: Date | undefined;
    }> {
      const [tombstoneRows, userRows] = await db.batch([
        db
          .select({ deletedAt: deletedUsers.deletedAt })
          .from(deletedUsers)
          .where(eq(deletedUsers.userId, currentUserId)),
        db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, currentUserId)),
      ]);
      return {
        userExists: userRows.length > 0,
        deletedAt: tombstoneRows[0]?.deletedAt,
      };
    },

    async clearMyDeletedAt(): Promise<void> {
      await db
        .delete(deletedUsers)
        .where(eq(deletedUsers.userId, currentUserId));
    },

    async ensureUserExists(
      resolveDisplayName?: () => Promise<string | null | undefined>,
    ): Promise<boolean> {
      const existing = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { id: true },
      });
      if (existing) return false;

      let displayName: string | null | undefined;
      try {
        displayName = await resolveDisplayName?.();
      } catch (err) {
        if (err instanceof DeletedUserError) throw err;
        displayName = undefined;
      }

      const now = toUnixSeconds();
      const inserted = await db.run(sql`
        INSERT INTO ${users} (id, username, created_at, updated_at)
        SELECT
          ${currentUserId}, ${displayName?.trim() || currentUserId},
          ${now}, ${now}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${deletedUsers}
          WHERE ${deletedUsers.userId} = ${currentUserId}
        )
        ON CONFLICT(id) DO NOTHING
      `);
      return inserted.meta.changes === 1;
    },

    async isBlockedWith(otherUserId: string): Promise<boolean> {
      const row = await db.query.blocks.findFirst({
        where: (t, { and: and_, or: or_, eq: eq_ }) =>
          or_(
            and_(
              eq_(t.blockerId, currentUserId),
              eq_(t.blockedId, otherUserId),
            ),
            and_(
              eq_(t.blockerId, otherUserId),
              eq_(t.blockedId, currentUserId),
            ),
          ),
        columns: { id: true },
      });
      return row !== undefined;
    },

    async createReport(
      targetUserId: string,
      reason: string,
      target: ReportTarget = { kind: "user" },
    ): Promise<Report> {
      if (targetUserId === currentUserId) {
        throw new Error(
          target.kind === "work_list"
            ? "自分の作品リストを通報することはできません"
            : target.kind === "tier_list"
              ? "自分の tier 表を通報することはできません"
              : "自分自身を通報することはできません",
        );
      }
      const targetUser = await db.query.users.findFirst({
        where: eq(users.id, targetUserId),
        columns: { id: true },
      });
      if (!targetUser) {
        throw new UserNotFoundError(targetUserId);
      }

      const nowMs = Date.now();
      const nowSec = Math.floor(nowMs / 1000);
      const sameTargetSinceSec = Math.floor(
        (nowMs - REPORT_SAME_TARGET_WINDOW_MS) / 1000,
      );
      const hourlySinceSec = Math.floor(
        (nowMs - REPORT_HOURLY_WINDOW_MS) / 1000,
      );

      const dedupCondition =
        target.kind === "work_list"
          ? sql`reported_work_list_id = ${target.id}`
          : target.kind === "tier_list"
            ? sql`reported_tier_list_id = ${target.id}`
            : sql`reported_user_id = ${targetUserId} AND reported_work_list_id IS NULL AND reported_tier_list_id IS NULL AND reported_tier_list_kind IS NULL`;

      let inserted;
      try {
        inserted = await db.run(sql`
        INSERT INTO ${reports} (
          reporter_id, reported_user_id, reported_work_list_id,
          reported_tier_list_id, reported_tier_list_kind,
          reason, created_at
        )
        SELECT
          ${currentUserId}, ${targetUserId},
          ${target.kind === "work_list" ? target.id : null},
          ${target.kind === "tier_list" ? target.id : null},
          ${target.kind === "tier_list" ? target.tierListKind : null},
          ${reason}, ${nowSec}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${reports}
          WHERE reporter_id = ${currentUserId}
            AND ${dedupCondition}
            AND created_at > ${sameTargetSinceSec}
        )
        AND (
          SELECT COUNT(*) FROM ${reports}
          WHERE reporter_id = ${currentUserId}
            AND created_at > ${hourlySinceSec}
        ) < ${REPORT_HOURLY_LIMIT}
      `);
      } catch (e) {
        if (isForeignKeyViolation(e)) throw new ReportTargetGoneError();
        throw e;
      }

      if (inserted.meta.changes === 0) {
        throw await buildReportRateLimitError(
          db,
          currentUserId,
          targetUserId,
          nowMs,
          target,
        );
      }
      return {
        id: inserted.meta.last_row_id,
        reporterId: currentUserId,
        reportedUserId: targetUserId,
        reportedWorkListId: target.kind === "work_list" ? target.id : null,
        reportedTierListId: target.kind === "tier_list" ? target.id : null,
        reportedTierListKind:
          target.kind === "tier_list" ? target.tierListKind : null,
        reason,
        status: "open",
        resolutionNote: null,
        resolvedAt: null,
        createdAt: new Date(nowSec * 1000),
      };
    },

    async blockUser(targetUserId: string): Promise<void> {
      if (targetUserId === currentUserId) {
        throw new Error("自分自身をブロックすることはできません");
      }
      const target = await db.query.users.findFirst({
        where: eq(users.id, targetUserId),
        columns: { id: true },
      });
      if (!target) {
        throw new UserNotFoundError(targetUserId);
      }
      await db.batch([
        db
          .insert(blocks)
          .values({
            blockerId: currentUserId,
            blockedId: targetUserId,
            createdAt: new Date(),
          })
          .onConflictDoNothing(),
        db
          .delete(friends)
          .where(
            and(
              eq(friends.userId, currentUserId),
              eq(friends.friendId, targetUserId),
            ),
          ),
        db
          .delete(friends)
          .where(
            and(
              eq(friends.userId, targetUserId),
              eq(friends.friendId, currentUserId),
            ),
          ),
        db
          .delete(friendRequests)
          .where(
            or(
              and(
                eq(friendRequests.requesterId, currentUserId),
                eq(friendRequests.addresseeId, targetUserId),
              ),
              and(
                eq(friendRequests.requesterId, targetUserId),
                eq(friendRequests.addresseeId, currentUserId),
              ),
            ),
          ),
        db
          .delete(friendNotes)
          .where(
            or(
              and(
                eq(friendNotes.ownerId, currentUserId),
                eq(friendNotes.friendId, targetUserId),
              ),
              and(
                eq(friendNotes.ownerId, targetUserId),
                eq(friendNotes.friendId, currentUserId),
              ),
            ),
          ),
        deleteExchangeRecordsBetween(db, currentUserId, targetUserId),
        deleteFriendThanksBetween(db, currentUserId, targetUserId),
      ]);
    },

    async unblockUser(targetUserId: string): Promise<void> {
      await db
        .delete(blocks)
        .where(
          and(
            eq(blocks.blockerId, currentUserId),
            eq(blocks.blockedId, targetUserId),
          ),
        );
    },

    /**
     * cursor は "<ソートキー>_<userId>"（likes はいいね数、new は
     * created_at の unix 秒）。user_id 自体が "_" を含むので
     * 先頭の "_" だけで区切る。
     */
    async countPublicUsers(): Promise<number> {
      const notBlockedCondition = notBlockedBetween(
        db,
        currentUserId,
        users.id,
      );
      const [row] = await db
        .select({ total: count() })
        .from(users)
        .where(
          and(
            eq(users.basicVisibility, "public"),
            isNull(users.publicListExclusion),
            notBlockedCondition,
          ),
        );
      return row?.total ?? 0;
    },

    async getPublicUsers(input: {
      sort: PublicUsersSort;
      cursor?: string | undefined;
      limit: number;
    }): Promise<{ items: PublicUserSummary[]; hasMore: boolean }> {
      const likeCountExpr = sql<number>`(
        SELECT COUNT(*) FROM ${userLikes}
        WHERE ${userLikes.likedUserId} = ${users.id}
      )`;
      const likedByMeExpr = sql<boolean>`EXISTS (
        SELECT 1 FROM ${userLikes}
        WHERE ${userLikes.userId} = ${currentUserId}
          AND ${userLikes.likedUserId} = ${users.id}
      )`;
      const notBlockedCondition = notBlockedBetween(
        db,
        currentUserId,
        users.id,
      );

      let cursorCondition: SQL | undefined;
      if (input.cursor !== undefined) {
        const sep = input.cursor.indexOf("_");
        const sortKey = Number(input.cursor.slice(0, sep));
        const cursorUserId = input.cursor.slice(sep + 1);
        const sortExpr =
          input.sort === "likes" ? likeCountExpr : sql`${users.createdAt}`;
        cursorCondition = sql`(
          ${sortExpr} < ${sortKey}
          OR (${sortExpr} = ${sortKey} AND ${users.id} < ${cursorUserId})
        )`;
      }

      const orderExpr =
        input.sort === "likes" ? likeCountExpr : sql`${users.createdAt}`;
      const rows = await db
        .select({
          id: users.id,
          username: users.username,
          profileImageUrl: users.profileImageUrl,
          bio: users.bio,
          favoriteQuote: users.favoriteQuote,
          meishiVisibility: users.meishiVisibility,
          createdAt: users.createdAt,
          // 相関サブクエリを持つ sql フラグメントは .as() で包まないと
          // SELECT 句側でカラム参照が非修飾名に潰れ、内側テーブルの
          // 同名カラムと比較してしまう（work-lists/repository.ts と同じ対策）。
          likeCount: sql<number>`${likeCountExpr}`.as("like_count"),
          likedByMe: sql<number>`${likedByMeExpr}`.as("liked_by_me"),
        })
        .from(users)
        .where(
          and(
            eq(users.basicVisibility, "public"),
            isNull(users.publicListExclusion),
            notBlockedCondition,
            cursorCondition,
          ),
        )
        .orderBy(desc(orderExpr), desc(users.id))
        .limit(input.limit + 1);

      const items = rows
        .slice(0, input.limit)
        .map(({ meishiVisibility, ...row }) => ({
          ...row,
          likedByMe: row.likedByMe === 1,
          meishiPublic: meishiVisibility === "public",
        }));
      return {
        items: await withGenres(db, items),
        hasMore: rows.length > input.limit,
      };
    },

    async findPublicUser(
      userId: string,
    ): Promise<{ id: string; username: string } | null> {
      const row = await db.query.users.findFirst({
        where: and(
          eq(users.id, userId),
          eq(users.basicVisibility, "public"),
          notBlockedBetween(db, currentUserId, users.id),
        ),
        columns: { id: true, username: true },
      });
      return row ?? null;
    },

    async likeUser(userId: string): Promise<void> {
      if (userId === currentUserId) {
        throw new Error("自分の名刺にいいねはできません");
      }
      const target = await this.findPublicUser(userId);
      if (!target) throw new UserNotFoundError(userId);
      await db
        .insert(userLikes)
        .values({
          userId: currentUserId,
          likedUserId: userId,
          createdAt: new Date(),
        })
        .onConflictDoNothing();
    },

    async unlikeUser(userId: string): Promise<void> {
      await db
        .delete(userLikes)
        .where(
          and(
            eq(userLikes.userId, currentUserId),
            eq(userLikes.likedUserId, userId),
          ),
        );
    },

    async countUserLikes(userId: string): Promise<number> {
      const [row] = await db
        .select({ c: count() })
        .from(userLikes)
        .where(eq(userLikes.likedUserId, userId));
      return row?.c ?? 0;
    },

    async getMyBlocks(): Promise<BlockedUser[]> {
      return db
        .select({
          blockedId: blocks.blockedId,
          createdAt: blocks.createdAt,
          username: users.username,
          profileImageUrl: users.profileImageUrl,
        })
        .from(blocks)
        .innerJoin(users, eq(blocks.blockedId, users.id))
        .where(eq(blocks.blockerId, currentUserId))
        .orderBy(desc(blocks.createdAt));
    },

    async setMyGenres(genres: string[]): Promise<void> {
      // D1 は db.batch() でアトミックに複数クエリを実行する
      // （SQLite の BEGIN TRANSACTION は D1 では使用不可のため db.transaction() は使わない）
      const deleteQuery = db
        .delete(userGenres)
        .where(eq(userGenres.userId, currentUserId));
      if (genres.length > 0) {
        const insertQuery = db
          .insert(userGenres)
          .values(genres.map((genre) => ({ userId: currentUserId, genre })));
        await db.batch([deleteQuery, insertQuery]);
      } else {
        await deleteQuery;
      }
    },

    async getMyGenres(): Promise<string[]> {
      const rows = await db.query.userGenres.findMany({
        where: eq(userGenres.userId, currentUserId),
      });
      return rows.map((r) => r.genre);
    },

    async deleteMyAccount(): Promise<void> {
      const now = new Date();
      // 利用者のデータを持つテーブルはすべて users を ON DELETE CASCADE で
      // 参照している（相手側の列も含む。いいね・フレンド・通報・ブロックなど）。
      // D1 は外部キーを常に強制するので、users の行を消せば子孫も消える。
      await db.batch([
        db.delete(users).where(eq(users.id, currentUserId)),
        db
          .insert(deletedUsers)
          .values({ userId: currentUserId, deletedAt: now })
          .onConflictDoUpdate({
            target: deletedUsers.userId,
            set: { deletedAt: now },
          }),
      ]);
    },

    async getMyDeletionSummary(): Promise<{
      watchHistories: number;
      favorites: number;
      friends: number;
      tierLists: number;
      workLists: number;
    }> {
      const [wh, fav, fr, tl, wl] = await db.batch([
        db
          .select({ c: count() })
          .from(watchHistory)
          .where(eq(watchHistory.userId, currentUserId)),
        db
          .select({ c: count() })
          .from(favorites)
          .where(eq(favorites.userId, currentUserId)),
        db
          .select({ c: count() })
          .from(friends)
          .where(eq(friends.userId, currentUserId)),
        db
          .select({ c: count() })
          .from(tierLists)
          .where(eq(tierLists.userId, currentUserId)),
        db
          .select({ c: count() })
          .from(workLists)
          .where(eq(workLists.userId, currentUserId)),
      ]);
      return {
        watchHistories: wh[0]?.c ?? 0,
        favorites: fav[0]?.c ?? 0,
        friends: fr[0]?.c ?? 0,
        tierLists: tl[0]?.c ?? 0,
        workLists: wl[0]?.c ?? 0,
      };
    },
  };
}
