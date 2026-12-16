import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@api/db/client";
import {
  annictCharacters,
  annictWorks,
  tierLists,
  tierListItems,
} from "@api/db/schema";
import type { TierList, TierListKind } from "@api/db/schema";
import type { AnnictWorkMeta } from "../works/repository";
import { isForeignKeyViolation } from "../users/repository";

export type TierListItemWithWork = {
  kind: "work";
  annictWorkId: number;
  tierKey: string;
  position: number;
} & AnnictWorkMeta;

export type TierListItemWithCharacter = {
  kind: "character";
  annictCharacterId: number;
  tierKey: string;
  position: number;
  name: string;
  nameKana: string | null;
  nameEn: string | null;
  imageUrl: string | null;
};

export type TierListItem = TierListItemWithWork | TierListItemWithCharacter;

export type TierListSummary = TierList & { itemCount: number };

export type TierListWithItems = TierList & { items: TierListItem[] };

export type TierListItemInput = {
  annictWorkId: number | null;
  annictCharacterId: number | null;
  tierKey: string;
  position: number;
};

export async function fetchTierListItems(
  db: DrizzleDb,
  tierListId: number,
): Promise<TierListItem[]> {
  const [workItems, characterItems] = await Promise.all([
    db
      .select({
        // tier_list_items.annict_work_id はキャラクター行で null になる列。
        // INNER JOIN で一致した作品側の主キー（非 null）を読む。
        annictWorkId: annictWorks.annictWorkId,
        tierKey: tierListItems.tierKey,
        position: tierListItems.position,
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
      .from(tierListItems)
      .innerJoin(
        annictWorks,
        eq(tierListItems.annictWorkId, annictWorks.annictWorkId),
      )
      .where(eq(tierListItems.tierListId, tierListId))
      .orderBy(tierListItems.position),
    db
      .select({
        annictCharacterId: tierListItems.annictCharacterId,
        tierKey: tierListItems.tierKey,
        position: tierListItems.position,
        name: annictCharacters.name,
        nameKana: annictCharacters.nameKana,
        nameEn: annictCharacters.nameEn,
        imageUrl: annictCharacters.imageUrl,
      })
      .from(tierListItems)
      .innerJoin(
        annictCharacters,
        eq(tierListItems.annictCharacterId, annictCharacters.annictCharacterId),
      )
      .where(eq(tierListItems.tierListId, tierListId))
      .orderBy(tierListItems.position),
  ]);
  return [
    ...workItems.map((item): TierListItemWithWork => ({
      kind: "work",
      annictWorkId: item.annictWorkId,
      tierKey: item.tierKey,
      position: item.position,
      title: item.title,
      titleKana: item.titleKana,
      titleEn: item.titleEn,
      seasonName: item.seasonName,
      seasonYear: item.seasonYear,
      imageUrl: item.imageUrl,
      resolvedImageUrl: item.resolvedImageUrl,
      imageSource: item.imageSource,
      imageR2Key: item.imageR2Key,
      watchersCount: item.watchersCount,
    })),
    ...characterItems.map((item): TierListItemWithCharacter => ({
      kind: "character",
      annictCharacterId: item.annictCharacterId!,
      tierKey: item.tierKey,
      position: item.position,
      name: item.name,
      nameKana: item.nameKana,
      nameEn: item.nameEn,
      imageUrl: item.imageUrl,
    })),
  ];
}

export type TierListSaveInput = {
  kind: TierListKind;
  season?: string | undefined;
  annictWorkId?: number | undefined;
  title: string;
  description?: string | null | undefined;
  tiersJson: string;
  isPublic?: boolean | undefined;
  items: TierListItemInput[];
};

export function tierListsRepository(db: DrizzleDb, currentUserId: string) {
  function subjectCondition(input: {
    kind: TierListKind;
    season?: string | undefined;
    annictWorkId?: number | undefined;
  }) {
    if (input.kind === "season") {
      return and(
        eq(tierLists.userId, currentUserId),
        eq(tierLists.kind, "season"),
        eq(tierLists.season, input.season ?? ""),
      );
    }
    if (input.kind === "character") {
      return and(
        eq(tierLists.userId, currentUserId),
        eq(tierLists.kind, "character"),
        eq(tierLists.annictWorkId, input.annictWorkId ?? -1),
      );
    }
    return undefined;
  }

  function itemsReplaceQueries(
    tierListId: number,
    items: TierListItemInput[],
  ): BatchItem<"sqlite">[] {
    const queries: BatchItem<"sqlite">[] = [
      db.delete(tierListItems).where(eq(tierListItems.tierListId, tierListId)),
    ];
    // 1 行あたり 5 カラム。D1 のバインド変数上限 100 を下回るようチャンクする。
    const ITEM_CHUNK = 16; // 16 * 5 = 80 < 100
    for (let i = 0; i < items.length; i += ITEM_CHUNK) {
      queries.push(
        db.insert(tierListItems).values(
          items.slice(i, i + ITEM_CHUNK).map((item) => ({
            tierListId,
            annictWorkId: item.annictWorkId,
            annictCharacterId: item.annictCharacterId,
            tierKey: item.tierKey,
            position: item.position,
          })),
        ),
      );
    }
    return queries;
  }

  async function replaceItems(
    tierListId: number,
    items: TierListItemInput[],
  ): Promise<void> {
    await db.batch(
      itemsReplaceQueries(tierListId, items) as [
        BatchItem<"sqlite">,
        ...BatchItem<"sqlite">[],
      ],
    );
  }

  return {
    async getMyTierList(id: number): Promise<TierListWithItems | undefined> {
      const list = await db.query.tierLists.findFirst({
        where: and(eq(tierLists.id, id), eq(tierLists.userId, currentUserId)),
      });
      if (!list) return undefined;

      const items = await fetchTierListItems(db, list.id);
      return { ...list, items };
    },

    async getMyTierLists(filter?: {
      kind?: TierListKind | undefined;
      season?: string | undefined;
      annictWorkId?: number | undefined;
    }): Promise<TierListSummary[]> {
      const rows = await db
        .select({ list: tierLists, itemCount: count(tierListItems.id) })
        .from(tierLists)
        .leftJoin(tierListItems, eq(tierListItems.tierListId, tierLists.id))
        .where(
          and(
            eq(tierLists.userId, currentUserId),
            filter?.kind ? eq(tierLists.kind, filter.kind) : undefined,
            filter?.season !== undefined
              ? eq(tierLists.season, filter.season)
              : undefined,
            filter?.annictWorkId !== undefined
              ? eq(tierLists.annictWorkId, filter.annictWorkId)
              : undefined,
          ),
        )
        .groupBy(tierLists.id)
        .orderBy(desc(tierLists.updatedAt));
      return rows.map((row) => ({
        ...row.list,
        itemCount: row.itemCount,
      }));
    },

    async saveMyTierList(
      input: TierListSaveInput,
    ): Promise<{ tierList: TierListWithItems; created: boolean }> {
      const now = new Date();
      const inserted = await db
        .insert(tierLists)
        .values({
          userId: currentUserId,
          kind: input.kind,
          season: input.season ?? null,
          annictWorkId: input.annictWorkId ?? null,
          title: input.title,
          description: input.description ?? null,
          tiersJson: input.tiersJson,
          isPublic: input.isPublic ?? false,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
      const created = inserted.meta.changes === 1;
      const condition = subjectCondition(input);
      if (!created && condition !== undefined) {
        await db
          .update(tierLists)
          .set({
            title: input.title,
            tiersJson: input.tiersJson,
            ...(input.description !== undefined && {
              description: input.description,
            }),
            ...(input.isPublic !== undefined && { isPublic: input.isPublic }),
            updatedAt: now,
          })
          .where(condition);
      }

      const saved = condition
        ? await db.query.tierLists.findFirst({ where: condition })
        : await db.query.tierLists.findFirst({
            where: eq(tierLists.id, Number(inserted.meta.last_row_id)),
          });
      if (!saved) throw new Error("tier 表の保存に失敗しました");

      await replaceItems(saved.id, input.items);

      const result = await this.getMyTierList(saved.id);
      if (!result) throw new Error("tier 表の保存に失敗しました");
      return { tierList: result, created };
    },

    async updateMyTierList(
      id: number,
      input: Omit<TierListSaveInput, "kind" | "season" | "annictWorkId">,
    ): Promise<TierListWithItems | undefined> {
      const existing = await db.query.tierLists.findFirst({
        where: and(eq(tierLists.id, id), eq(tierLists.userId, currentUserId)),
        columns: { id: true },
      });
      if (!existing) return undefined;

      try {
        await db.batch([
          db
            .update(tierLists)
            .set({
              title: input.title,
              tiersJson: input.tiersJson,
              ...(input.description !== undefined && {
                description: input.description,
              }),
              ...(input.isPublic !== undefined && {
                isPublic: input.isPublic,
              }),
              updatedAt: new Date(),
            })
            .where(eq(tierLists.id, id)),
          ...itemsReplaceQueries(id, input.items),
        ] as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
      } catch (e) {
        if (isForeignKeyViolation(e)) return undefined;
        throw e;
      }
      return this.getMyTierList(id);
    },

    async shareMyTierList(
      id: number,
    ): Promise<
      { shareToken: string; issuedNow: boolean; title: string } | undefined
    > {
      const list = await db.query.tierLists.findFirst({
        where: and(eq(tierLists.id, id), eq(tierLists.userId, currentUserId)),
      });
      if (!list) return undefined;
      if (list.shareToken) {
        return {
          shareToken: list.shareToken,
          issuedNow: false,
          title: list.title,
        };
      }

      const issued = await db
        .update(tierLists)
        .set({ shareToken: crypto.randomUUID() })
        .where(and(eq(tierLists.id, list.id), isNull(tierLists.shareToken)));
      const updated = await db.query.tierLists.findFirst({
        where: eq(tierLists.id, list.id),
        columns: { shareToken: true },
      });
      if (!updated?.shareToken) return undefined;
      return {
        shareToken: updated.shareToken,
        issuedNow: issued.meta.changes === 1,
        title: list.title,
      };
    },

    async unshareMyTierList(id: number): Promise<boolean> {
      const list = await db.query.tierLists.findFirst({
        where: and(eq(tierLists.id, id), eq(tierLists.userId, currentUserId)),
        columns: { id: true },
      });
      if (!list) return false;
      await db
        .update(tierLists)
        .set({ shareToken: null })
        .where(eq(tierLists.id, list.id));
      return true;
    },

    async deleteMyTierList(id: number): Promise<boolean> {
      const list = await db.query.tierLists.findFirst({
        where: and(eq(tierLists.id, id), eq(tierLists.userId, currentUserId)),
        columns: { id: true },
      });
      if (!list) return false;
      await db.delete(tierLists).where(eq(tierLists.id, list.id));
      return true;
    },
  };
}
