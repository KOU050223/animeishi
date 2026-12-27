import { sectionVisibleTo } from "../users/visibility";
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@api/db/client";
import {
  annictWorks,
  users,
  workLists,
  workListItems,
  workListLikes,
} from "@api/db/schema";
import type { WorkList } from "@api/db/schema";
import type { AnnictWorkMeta } from "../works/repository";
import { notBlockedBetween } from "@api/features/users/blockConditions";

export type WorkListItemWithWork = {
  annictWorkId: number;
  position: number;
} & AnnictWorkMeta;

export type WorkListWithItems = WorkList & {
  items: WorkListItemWithWork[];
};

export type WorkListSummary = WorkList & {
  itemCount: number;
  containsWork: boolean;
};

export type WorkListItemInput = {
  annictWorkId: number;
  position: number;
};

export class OwnWorkListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OwnWorkListError";
  }
}

export type PublicWorkListRow = {
  id: number;
  title: string;
  description: string | null;
  createdAt: Date;
  owner: {
    userId: string;
    username: string;
    profileImageUrl: string | null;
  };
  itemCount: number;
  likeCount: number;
  likedByMe: boolean;
};

export type PublicWorkListSort = "likes" | "new";

export type PublicWorkListDetail = PublicWorkListRow & {
  items: WorkListItemWithWork[];
};

export const PUBLIC_LIST_THUMBNAILS = 3;

/** 1 件を開くとき。推しが「交換した相手だけ」の人のリストも、フレンドなら見える */
function singleListVisibility(db: DrizzleDb, currentUserId: string) {
  return and(
    eq(workLists.isPublic, true),
    sectionVisibleTo(db, users.basicVisibility, users.id, currentUserId),
    sectionVisibleTo(db, users.oshiVisibility, users.id, currentUserId),
    notBlockedBetween(db, currentUserId, workLists.userId),
  );
}

function publicListVisibility(
  db: DrizzleDb,
  currentUserId: string,
): ReturnType<typeof and> {
  return and(
    eq(workLists.isPublic, true),
    // 一覧には作者名も出るので、基本情報と推しがどちらも全体公開の人だけ
    eq(users.basicVisibility, "public"),
    eq(users.oshiVisibility, "public"),
    notBlockedBetween(db, currentUserId, workLists.userId),
  );
}

export async function fetchWorkListItems(
  db: DrizzleDb,
  workListId: number,
): Promise<WorkListItemWithWork[]> {
  return db
    .select({
      annictWorkId: workListItems.annictWorkId,
      position: workListItems.position,
      title: annictWorks.title,
      titleKana: annictWorks.titleKana,
      titleEn: annictWorks.titleEn,
      seasonName: annictWorks.seasonName,
      seasonYear: annictWorks.seasonYear,
      imageUrl: annictWorks.imageUrl,
      resolvedImageUrl: annictWorks.resolvedImageUrl,
      imageSource: annictWorks.imageSource,
      imageR2Key: annictWorks.imageR2Key,
      watchersCount: annictWorks.watchersCount,
    })
    .from(workListItems)
    .innerJoin(
      annictWorks,
      eq(workListItems.annictWorkId, annictWorks.annictWorkId),
    )
    .where(eq(workListItems.workListId, workListId))
    .orderBy(workListItems.position);
}

export async function fetchWorkListTopWorks(
  db: DrizzleDb,
  workListIds: number[],
  perList: number,
): Promise<Map<number, { annictWorkId: number; title: string }[]>> {
  const result = new Map<number, { annictWorkId: number; title: string }[]>();
  if (workListIds.length === 0) return result;

  const rows = await db
    .select({
      workListId: workListItems.workListId,
      annictWorkId: workListItems.annictWorkId,
      title: annictWorks.title,
    })
    .from(workListItems)
    .innerJoin(
      annictWorks,
      eq(workListItems.annictWorkId, annictWorks.annictWorkId),
    )
    .where(inArray(workListItems.workListId, workListIds))
    .orderBy(workListItems.position);

  for (const row of rows) {
    const list = result.get(row.workListId) ?? [];
    if (list.length < perList) {
      list.push({ annictWorkId: row.annictWorkId, title: row.title });
      result.set(row.workListId, list);
    }
  }
  return result;
}

export function workListsRepository(db: DrizzleDb, currentUserId: string) {
  const findMyList = (id: number) =>
    db.query.workLists.findFirst({
      where: (t, { and: and_, eq: eq_ }) =>
        and_(eq_(t.userId, currentUserId), eq_(t.id, id)),
    });

  async function findPublicWorkListWithOwner(id: number) {
    const rows = await db
      .select({
        list: workLists,
        owner: {
          id: users.id,
          username: users.username,
          profileImageUrl: users.profileImageUrl,
        },
      })
      .from(workLists)
      .innerJoin(users, eq(workLists.userId, users.id))
      .where(
        and(eq(workLists.id, id), singleListVisibility(db, currentUserId)),
      );
    return rows[0];
  }

  return {
    async getMyWorkList(id: number): Promise<WorkListWithItems | undefined> {
      const list = await findMyList(id);
      if (!list) return undefined;

      const items = await fetchWorkListItems(db, list.id);
      return { ...list, items };
    },

    async getMyWorkLists(containsWorkId?: number): Promise<WorkListSummary[]> {
      const rows = await db
        .select({ list: workLists, itemCount: count(workListItems.id) })
        .from(workLists)
        .leftJoin(workListItems, eq(workListItems.workListId, workLists.id))
        .where(eq(workLists.userId, currentUserId))
        .groupBy(workLists.id)
        .orderBy(desc(workLists.updatedAt));

      let containingIds = new Set<number>();
      if (containsWorkId !== undefined) {
        const containing = await db
          .select({ workListId: workListItems.workListId })
          .from(workListItems)
          .innerJoin(workLists, eq(workListItems.workListId, workLists.id))
          .where(
            and(
              eq(workLists.userId, currentUserId),
              eq(workListItems.annictWorkId, containsWorkId),
            ),
          );
        containingIds = new Set(containing.map((row) => row.workListId));
      }

      return rows.map((row) => ({
        ...row.list,
        itemCount: row.itemCount,
        containsWork: containingIds.has(row.list.id),
      }));
    },

    async saveMyWorkList(input: {
      id?: number;
      title: string;
      description: string | null;
      isPublic?: boolean | undefined;
      items: WorkListItemInput[];
    }): Promise<{ workList: WorkListWithItems; created: boolean } | undefined> {
      const now = new Date();
      let savedId: number;
      let created = false;

      if (input.id === undefined) {
        const inserted = await db
          .insert(workLists)
          .values({
            userId: currentUserId,
            title: input.title,
            description: input.description,
            isPublic: input.isPublic ?? false,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: workLists.id });
        savedId = inserted[0]!.id;
        created = true;
      } else {
        const updated = await db
          .update(workLists)
          .set({
            title: input.title,
            description: input.description,
            ...(input.isPublic !== undefined
              ? { isPublic: input.isPublic }
              : {}),
            updatedAt: now,
          })
          .where(
            and(
              eq(workLists.id, input.id),
              eq(workLists.userId, currentUserId),
            ),
          );
        if (updated.meta.changes === 0) return undefined;
        savedId = input.id;
      }

      const queries: BatchItem<"sqlite">[] = [
        db.delete(workListItems).where(eq(workListItems.workListId, savedId)),
      ];
      // 1 行あたり 3 カラム。D1 のバインド変数上限 100 を下回るようチャンクする。
      const ITEM_CHUNK = 30;
      for (let i = 0; i < input.items.length; i += ITEM_CHUNK) {
        queries.push(
          db.insert(workListItems).values(
            input.items.slice(i, i + ITEM_CHUNK).map((item) => ({
              workListId: savedId,
              annictWorkId: item.annictWorkId,
              position: item.position,
            })),
          ),
        );
      }
      await db.batch(
        queries as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
      );

      const result = await this.getMyWorkList(savedId);
      if (!result) throw new Error("作品リストの保存に失敗しました");
      return { workList: result, created };
    },

    async addMyWorkListItem(
      id: number,
      annictWorkId: number,
    ): Promise<{ workList: WorkListWithItems; added: boolean } | undefined> {
      const list = await findMyList(id);
      if (!list) return undefined;

      const inserted = await db
        .insert(workListItems)
        .values({
          workListId: id,
          annictWorkId,
          position: sql<number>`(select coalesce(max(${workListItems.position}), -1) + 1 from ${workListItems} where ${workListItems.workListId} = ${id})`,
        })
        .onConflictDoNothing()
        .returning({ id: workListItems.id });
      const added = inserted.length > 0;
      if (added) {
        await db
          .update(workLists)
          .set({ updatedAt: new Date() })
          .where(eq(workLists.id, id));
      }

      const workList = await this.getMyWorkList(id);
      if (!workList) throw new Error("作品リストの取得に失敗しました");
      return { workList, added };
    },

    async shareMyWorkList(
      id: number,
    ): Promise<{ shareToken: string; issuedNow: boolean } | undefined> {
      const list = await findMyList(id);
      if (!list) return undefined;
      if (list.shareToken) {
        return { shareToken: list.shareToken, issuedNow: false };
      }

      const issued = await db
        .update(workLists)
        .set({ shareToken: crypto.randomUUID() })
        .where(and(eq(workLists.id, list.id), isNull(workLists.shareToken)));
      const updated = await db.query.workLists.findFirst({
        where: eq(workLists.id, list.id),
        columns: { shareToken: true },
      });
      if (!updated?.shareToken) return undefined;
      return {
        shareToken: updated.shareToken,
        issuedNow: issued.meta.changes === 1,
      };
    },

    async unshareMyWorkList(id: number): Promise<boolean> {
      const list = await findMyList(id);
      if (!list) return false;
      await db
        .update(workLists)
        .set({ shareToken: null })
        .where(eq(workLists.id, list.id));
      return true;
    },

    async deleteMyWorkList(id: number): Promise<boolean> {
      const list = await findMyList(id);
      if (!list) return false;
      await db.delete(workLists).where(eq(workLists.id, list.id));
      return true;
    },

    async countPublicWorkLists(): Promise<number> {
      const [row] = await db
        .select({ total: count() })
        .from(workLists)
        .innerJoin(users, eq(workLists.userId, users.id))
        .where(
          and(
            publicListVisibility(db, currentUserId),
            isNull(users.publicListExclusion),
          ),
        );
      return row?.total ?? 0;
    },

    async getPublicWorkLists(opts: {
      sort: PublicWorkListSort;
      cursor?: { id: number; likeCount?: number | undefined } | undefined;
      limit: number;
    }): Promise<PublicWorkListRow[]> {
      const likeCountExpr = sql<number>`(select count(*) from ${workListLikes} where ${workListLikes.workListId} = ${workLists.id})`;
      const cursorCondition =
        opts.cursor === undefined
          ? undefined
          : opts.sort === "likes"
            ? or(
                lt(likeCountExpr, opts.cursor.likeCount ?? 0),
                and(
                  eq(likeCountExpr, opts.cursor.likeCount ?? 0),
                  lt(workLists.id, opts.cursor.id),
                ),
              )
            : lt(workLists.id, opts.cursor.id);

      const rows = await db
        .select({
          id: workLists.id,
          title: workLists.title,
          description: workLists.description,
          createdAt: workLists.createdAt,
          ownerUserId: users.id,
          ownerUsername: users.username,
          ownerProfileImageUrl: users.profileImageUrl,
          itemCount:
            sql<number>`(select count(*) from ${workListItems} where ${workListItems.workListId} = ${workLists.id})`.as(
              "item_count",
            ),
          likeCount: sql<number>`${likeCountExpr}`.as("like_count"),
          likedByMe:
            sql<number>`exists(select 1 from ${workListLikes} where ${workListLikes.workListId} = ${workLists.id} and ${workListLikes.userId} = ${currentUserId})`.as(
              "liked_by_me",
            ),
        })
        .from(workLists)
        .innerJoin(users, eq(workLists.userId, users.id))
        .where(
          and(
            publicListVisibility(db, currentUserId),
            isNull(users.publicListExclusion),
            cursorCondition,
          ),
        )
        .orderBy(
          ...(opts.sort === "likes"
            ? [desc(likeCountExpr), desc(workLists.id)]
            : [desc(workLists.id)]),
        )
        .limit(opts.limit + 1);

      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        createdAt: row.createdAt,
        owner: {
          userId: row.ownerUserId,
          username: row.ownerUsername,
          profileImageUrl: row.ownerProfileImageUrl,
        },
        itemCount: row.itemCount,
        likeCount: row.likeCount,
        likedByMe: row.likedByMe === 1,
      }));
    },

    async findPublicWorkList(id: number): Promise<WorkList | undefined> {
      return (await findPublicWorkListWithOwner(id))?.list;
    },

    async getPublicWorkList(
      id: number,
    ): Promise<PublicWorkListDetail | undefined> {
      const found = await findPublicWorkListWithOwner(id);
      if (!found) return undefined;
      const { list, owner } = found;

      const [items, likeCount, like] = await Promise.all([
        fetchWorkListItems(db, id),
        this.countWorkListLikes(id),
        db.query.workListLikes.findFirst({
          where: (t, { and: and_, eq: eq_ }) =>
            and_(eq_(t.userId, currentUserId), eq_(t.workListId, id)),
          columns: { id: true },
        }),
      ]);

      return {
        id: list.id,
        title: list.title,
        description: list.description,
        createdAt: list.createdAt,
        owner: {
          userId: owner.id,
          username: owner.username,
          profileImageUrl: owner.profileImageUrl,
        },
        itemCount: items.length,
        likeCount,
        likedByMe: like !== undefined,
        items,
      };
    },

    async likeWorkList(id: number): Promise<{ likeCount: number } | undefined> {
      const list = await this.findPublicWorkList(id);
      if (!list) return undefined;
      if (list.userId === currentUserId) {
        throw new OwnWorkListError("自分の作品リストにはいいねできません");
      }

      await db
        .insert(workListLikes)
        .values({
          userId: currentUserId,
          workListId: id,
          createdAt: new Date(),
        })
        .onConflictDoNothing();
      return { likeCount: await this.countWorkListLikes(id) };
    },

    async unlikeWorkList(
      id: number,
    ): Promise<{ likeCount: number } | undefined> {
      const list = await this.findPublicWorkList(id);
      if (!list) return undefined;

      await db
        .delete(workListLikes)
        .where(
          and(
            eq(workListLikes.userId, currentUserId),
            eq(workListLikes.workListId, id),
          ),
        );
      return { likeCount: await this.countWorkListLikes(id) };
    },

    async countWorkListLikes(id: number): Promise<number> {
      const rows = await db
        .select({ likeCount: count() })
        .from(workListLikes)
        .where(eq(workListLikes.workListId, id));
      return rows[0]?.likeCount ?? 0;
    },
  };
}
