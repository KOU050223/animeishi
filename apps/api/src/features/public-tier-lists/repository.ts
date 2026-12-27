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
import type { DrizzleDb } from "@api/db/client";
import {
  users,
  tierLists,
  tierListItems,
  tierListLikes,
  annictWorks,
  annictCharacters,
} from "@api/db/schema";
import type { TierListKind } from "@api/db/schema";
import type { TierRow } from "../share/service";
import { parseTiersJson } from "../share/service";
import { fetchTierListItems } from "../tier-lists/repository";
import { isForeignKeyViolation } from "../users/repository";
import { notBlockedBetween } from "@api/features/users/blockConditions";

export type PublicTierListsSort = "likes" | "new";

export type PublicTierListRow = {
  kind: "season" | "character" | "custom";
  id: number;
  title: string;
  description: string | null;
  tiersJson: string;
  createdAt: Date;
  season: string | null;
  annictWorkId: number | null;
  workTitle: string | null;
  ownerUserId: string;
  ownerUsername: string;
  ownerProfileImageUrl: string | null;
  itemCount: number;
  likeCount: number;
  likedByMe: boolean;
};

export type PublicTierListDetail = Omit<PublicTierListRow, "tiersJson"> & {
  tiers: TierRow[];
  items: Awaited<ReturnType<typeof fetchTierListItems>>;
};

export class OwnTierListError extends Error {
  constructor() {
    super("自分の tier 表にいいねはできません");
  }
}

/** 1 件を開くとき。推しが「交換した相手だけ」の人のリストも、フレンドなら見える */
function singleVisibilityCondition(db: DrizzleDb, currentUserId: string) {
  return and(
    eq(tierLists.isPublic, true),
    sectionVisibleTo(db, users.basicVisibility, users.id, currentUserId),
    sectionVisibleTo(db, users.oshiVisibility, users.id, currentUserId),
    notBlockedBetween(db, currentUserId, tierLists.userId),
  );
}

function visibilityCondition(db: DrizzleDb, currentUserId: string) {
  return and(
    eq(tierLists.isPublic, true),
    // 一覧には作者名も出るので、基本情報と推しがどちらも全体公開の人だけ
    eq(users.basicVisibility, "public"),
    eq(users.oshiVisibility, "public"),
    notBlockedBetween(db, currentUserId, tierLists.userId),
  );
}

const likeCountExpr = sql<number>`(
  SELECT COUNT(*) FROM ${tierListLikes}
  WHERE ${tierListLikes.tierListId} = ${tierLists.id}
)`;

function likedByMeExpr(currentUserId: string) {
  return sql<number>`EXISTS (
    SELECT 1 FROM ${tierListLikes}
    WHERE ${tierListLikes.userId} = ${currentUserId}
      AND ${tierListLikes.tierListId} = ${tierLists.id}
  )`;
}

export type ParsedCursor = { first: number; id: number };

export function parsePublicTierListCursor(
  cursor: string,
): ParsedCursor | undefined {
  const m = /^(\d+)_(\d+)$/.exec(cursor);
  return m ? { first: Number(m[1]), id: Number(m[2]) } : undefined;
}

const THUMB_COUNT = 3;

export type PublicTierListThumb =
  | { kind: "work"; annictWorkId: number; title: string }
  | { kind: "character"; imageUrl: string | null; name: string };

export function publicTierListsRepository(
  db: DrizzleDb,
  currentUserId: string,
) {
  async function findPublicRow(id: number): Promise<{
    id: number;
    kind: TierListKind;
    userId: string;
    title: string;
  } | null> {
    const rows = await db
      .select({
        id: tierLists.id,
        kind: tierLists.kind,
        userId: tierLists.userId,
        title: tierLists.title,
      })
      .from(tierLists)
      .innerJoin(users, eq(tierLists.userId, users.id))
      .where(
        and(eq(tierLists.id, id), singleVisibilityCondition(db, currentUserId)),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async function fetchHead(id: number): Promise<PublicTierListRow | null> {
    const rows = await db
      .select({
        kind: tierLists.kind,
        id: tierLists.id,
        title: tierLists.title,
        description: tierLists.description,
        tiersJson: tierLists.tiersJson,
        createdAt: tierLists.createdAt,
        season: tierLists.season,
        annictWorkId: tierLists.annictWorkId,
        workTitle: annictWorks.title,
        ownerUserId: users.id,
        ownerUsername: users.username,
        ownerProfileImageUrl: users.profileImageUrl,
        itemCount: sql<number>`(
          SELECT COUNT(*) FROM ${tierListItems}
          WHERE ${tierListItems.tierListId} = ${tierLists.id}
        )`.as("item_count"),
        likeCount: sql<number>`${likeCountExpr}`.as("like_count"),
        likedByMe: sql<number>`${likedByMeExpr(currentUserId)}`.as(
          "liked_by_me",
        ),
      })
      .from(tierLists)
      .innerJoin(users, eq(tierLists.userId, users.id))
      .leftJoin(
        annictWorks,
        eq(tierLists.annictWorkId, annictWorks.annictWorkId),
      )
      .where(
        and(eq(tierLists.id, id), singleVisibilityCondition(db, currentUserId)),
      )
      .limit(1);
    const r = rows[0];
    return r ? { ...r, likedByMe: r.likedByMe === 1 } : null;
  }

  return {
    async countPublicTierLists(): Promise<number> {
      const [row] = await db
        .select({ total: count() })
        .from(tierLists)
        .innerJoin(users, eq(tierLists.userId, users.id))
        .where(
          and(
            visibilityCondition(db, currentUserId),
            isNull(users.publicListExclusion),
          ),
        );
      return row?.total ?? 0;
    },

    async getPublicTierLists(input: {
      sort: PublicTierListsSort;
      cursor?: ParsedCursor | undefined;
      limit: number;
    }): Promise<{ items: PublicTierListRow[]; hasMore: boolean }> {
      const cursorCondition =
        input.cursor === undefined
          ? undefined
          : input.sort === "likes"
            ? or(
                lt(likeCountExpr, input.cursor.first),
                and(
                  eq(likeCountExpr, input.cursor.first),
                  lt(tierLists.id, input.cursor.id),
                ),
              )
            : or(
                lt(tierLists.createdAt, new Date(input.cursor.first * 1000)),
                and(
                  eq(tierLists.createdAt, new Date(input.cursor.first * 1000)),
                  lt(tierLists.id, input.cursor.id),
                ),
              );

      const rows = await db
        .select({
          kind: tierLists.kind,
          id: tierLists.id,
          title: tierLists.title,
          description: tierLists.description,
          tiersJson: tierLists.tiersJson,
          createdAt: tierLists.createdAt,
          season: tierLists.season,
          annictWorkId: tierLists.annictWorkId,
          workTitle: annictWorks.title,
          ownerUserId: users.id,
          ownerUsername: users.username,
          ownerProfileImageUrl: users.profileImageUrl,
          itemCount: sql<number>`(
            SELECT COUNT(*) FROM ${tierListItems}
            WHERE ${tierListItems.tierListId} = ${tierLists.id}
          )`.as("item_count"),
          likeCount: sql<number>`${likeCountExpr}`.as("like_count"),
          likedByMe: sql<number>`${likedByMeExpr(currentUserId)}`.as(
            "liked_by_me",
          ),
        })
        .from(tierLists)
        .innerJoin(users, eq(tierLists.userId, users.id))
        .leftJoin(
          annictWorks,
          eq(tierLists.annictWorkId, annictWorks.annictWorkId),
        )
        .where(
          and(
            visibilityCondition(db, currentUserId),
            isNull(users.publicListExclusion),
            cursorCondition,
          ),
        )
        .orderBy(
          ...(input.sort === "likes"
            ? [desc(likeCountExpr), desc(tierLists.id)]
            : [desc(tierLists.createdAt), desc(tierLists.id)]),
        )
        .limit(input.limit + 1);

      const hasMore = rows.length > input.limit;
      const items = rows
        .slice(0, input.limit)
        .map((r) => ({ ...r, likedByMe: r.likedByMe === 1 }));
      return { items, hasMore };
    },

    async findPublicTierList(id: number) {
      return findPublicRow(id);
    },

    async getPublicTierList(id: number): Promise<PublicTierListDetail | null> {
      const head = await fetchHead(id);
      if (!head) return null;
      const { tiersJson, ...rest } = head;
      const items = await fetchTierListItems(db, id);
      return { ...rest, tiers: parseTiersJson(tiersJson), items };
    },

    async likeTierList(id: number): Promise<{ likeCount: number } | null> {
      const row = await findPublicRow(id);
      if (!row) return null;
      if (row.userId === currentUserId) throw new OwnTierListError();
      try {
        await db
          .insert(tierListLikes)
          .values({
            userId: currentUserId,
            tierListId: id,
            createdAt: new Date(),
          })
          .onConflictDoNothing();
      } catch (e) {
        if (isForeignKeyViolation(e)) return null;
        throw e;
      }
      return { likeCount: await this.countTierListLikes(id) };
    },

    async unlikeTierList(id: number): Promise<{ likeCount: number } | null> {
      const row = await findPublicRow(id);
      if (!row) return null;
      await db
        .delete(tierListLikes)
        .where(
          and(
            eq(tierListLikes.userId, currentUserId),
            eq(tierListLikes.tierListId, id),
          ),
        );
      return { likeCount: await this.countTierListLikes(id) };
    },

    async countTierListLikes(id: number): Promise<number> {
      const [row] = await db
        .select({ c: sql<number>`COUNT(*)` })
        .from(tierListLikes)
        .where(eq(tierListLikes.tierListId, id));
      return row?.c ?? 0;
    },

    async fetchThumbnails(
      rows: PublicTierListRow[],
    ): Promise<Map<number, PublicTierListThumb[]>> {
      const result = new Map<number, PublicTierListThumb[]>();
      const ids = rows.map((r) => r.id);
      if (ids.length === 0) return result;

      const [workItems, characterItems] = await Promise.all([
        db
          .select({
            listId: tierListItems.tierListId,
            workId: tierListItems.annictWorkId,
            tierKey: tierListItems.tierKey,
            position: tierListItems.position,
            title: annictWorks.title,
          })
          .from(tierListItems)
          .innerJoin(
            annictWorks,
            eq(tierListItems.annictWorkId, annictWorks.annictWorkId),
          )
          .where(inArray(tierListItems.tierListId, ids)),
        db
          .select({
            listId: tierListItems.tierListId,
            characterId: tierListItems.annictCharacterId,
            tierKey: tierListItems.tierKey,
            position: tierListItems.position,
            imageUrl: annictCharacters.imageUrl,
            name: annictCharacters.name,
          })
          .from(tierListItems)
          .innerJoin(
            annictCharacters,
            eq(
              tierListItems.annictCharacterId,
              annictCharacters.annictCharacterId,
            ),
          )
          .where(inArray(tierListItems.tierListId, ids)),
      ]);

      const itemsByList = new Map<
        number,
        { tierKey: string; position: number; thumb: PublicTierListThumb }[]
      >();
      const push = (
        listId: number,
        entry: {
          tierKey: string;
          position: number;
          thumb: PublicTierListThumb;
        },
      ) => {
        const arr = itemsByList.get(listId) ?? [];
        arr.push(entry);
        itemsByList.set(listId, arr);
      };
      for (const item of workItems) {
        if (item.workId === null) continue;
        push(item.listId, {
          tierKey: item.tierKey,
          position: item.position,
          thumb: {
            kind: "work",
            annictWorkId: item.workId,
            title: item.title,
          },
        });
      }
      for (const item of characterItems) {
        if (item.characterId === null) continue;
        push(item.listId, {
          tierKey: item.tierKey,
          position: item.position,
          thumb: {
            kind: "character",
            imageUrl: item.imageUrl,
            name: item.name,
          },
        });
      }

      for (const row of rows) {
        const order = parseTiersJson(row.tiersJson).map((t) => t.key);
        const rankOf = (tierKey: string) => {
          const i = order.indexOf(tierKey);
          return i === -1 ? order.length : i;
        };
        const sorted = (itemsByList.get(row.id) ?? []).toSorted(
          (a, b) =>
            rankOf(a.tierKey) - rankOf(b.tierKey) || a.position - b.position,
        );
        result.set(
          row.id,
          sorted.slice(0, THUMB_COUNT).map((item) => item.thumb),
        );
      }
      return result;
    },
  };
}
