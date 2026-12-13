import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@api/db/client";
import { watchHistory, annictWorks, users } from "@api/db/schema";
import type {
  AnnictWork,
  WatchHistory,
  NewWatchHistory,
  NewAnnictWork,
} from "@api/db/schema";
import type { AnnictWorkMeta } from "../works/repository";
import { isUnchangedCachedWork, worksRepository } from "../works/repository";

export type WatchHistoryWithWork = WatchHistory &
  AnnictWorkMeta & {
    genres: string[] | null;
  };

// 1 行あたりのバインド変数 = カラム数。D1 上限 100 を下回るよう余裕を持たせる。
// watch_history の insert は 4 カラム。
const WATCH_INSERT_CHUNK = 20; // 20 * 4 = 80 変数 < 100
// inArray / getAnnictWorksByIds は id 1 件につきバインド変数 1 個。
const ID_CHUNK = 90;
const WRITE_BATCH = 50;

function isNonEmpty<T>(items: T[]): items is [T, ...T[]] {
  return items.length > 0;
}

export function watchHistoryRepository(db: DrizzleDb, currentUserId: string) {
  const runBatch = async (queries: BatchItem<"sqlite">[]) => {
    if (isNonEmpty(queries)) await db.batch(queries);
  };

  const listMyWatchHistory = (): Promise<WatchHistoryWithWork[]> =>
    db
      .select({
        id: watchHistory.id,
        userId: watchHistory.userId,
        annictWorkId: watchHistory.annictWorkId,
        state: watchHistory.state,
        updatedAt: watchHistory.updatedAt,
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
        genres: annictWorks.genres,
      })
      .from(watchHistory)
      .innerJoin(
        annictWorks,
        eq(watchHistory.annictWorkId, annictWorks.annictWorkId),
      )
      .where(eq(watchHistory.userId, currentUserId))
      .orderBy(desc(watchHistory.updatedAt));

  const applyWatchHistoryDiff = async (
    entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
    deleteMissing = true,
    clearedIds: number[] = [],
  ): Promise<void> => {
    const now = new Date();

    const existing = await db
      .select({
        annictWorkId: watchHistory.annictWorkId,
        state: watchHistory.state,
      })
      .from(watchHistory)
      .where(eq(watchHistory.userId, currentUserId));
    const existingState = new Map(
      existing.map((r) => [r.annictWorkId, r.state]),
    );

    const nextState = new Map<number, NewWatchHistory["state"]>();
    for (const e of entries) nextState.set(e.annictWorkId, e.state);

    const toInsert: Pick<NewWatchHistory, "annictWorkId" | "state">[] = [];
    const toUpdate: Pick<NewWatchHistory, "annictWorkId" | "state">[] = [];
    const toDeleteIds: number[] = [];
    for (const [annictWorkId, state] of nextState) {
      const prev = existingState.get(annictWorkId);
      if (prev === undefined) toInsert.push({ annictWorkId, state });
      else if (prev !== state) toUpdate.push({ annictWorkId, state });
    }
    if (deleteMissing) {
      for (const annictWorkId of existingState.keys()) {
        if (!nextState.has(annictWorkId)) toDeleteIds.push(annictWorkId);
      }
    } else {
      for (const annictWorkId of clearedIds) {
        if (existingState.has(annictWorkId) && !nextState.has(annictWorkId)) {
          toDeleteIds.push(annictWorkId);
        }
      }
    }

    const queries: BatchItem<"sqlite">[] = [];
    for (let i = 0; i < toDeleteIds.length; i += ID_CHUNK) {
      queries.push(
        db
          .delete(watchHistory)
          .where(
            and(
              eq(watchHistory.userId, currentUserId),
              inArray(
                watchHistory.annictWorkId,
                toDeleteIds.slice(i, i + ID_CHUNK),
              ),
            ),
          ),
      );
    }
    for (const u of toUpdate) {
      queries.push(
        db
          .update(watchHistory)
          .set({ state: u.state, updatedAt: now })
          .where(
            and(
              eq(watchHistory.userId, currentUserId),
              eq(watchHistory.annictWorkId, u.annictWorkId),
            ),
          ),
      );
    }
    for (let i = 0; i < toInsert.length; i += WATCH_INSERT_CHUNK) {
      queries.push(
        db
          .insert(watchHistory)
          .values(
            toInsert.slice(i, i + WATCH_INSERT_CHUNK).map((e) => ({
              userId: currentUserId,
              annictWorkId: e.annictWorkId,
              state: e.state,
              updatedAt: now,
            })),
          )
          .onConflictDoUpdate({
            target: [watchHistory.userId, watchHistory.annictWorkId],
            set: {
              state: sql`excluded.state`,
              updatedAt: sql`excluded.updated_at`,
            },
            setWhere: sql`${watchHistory.state} is not excluded.state`,
          }),
      );
    }
    for (let i = 0; i < queries.length; i += WRITE_BATCH) {
      await runBatch(queries.slice(i, i + WRITE_BATCH));
    }
  };

  return {
    async getMyWatchHistory(): Promise<WatchHistoryWithWork[]> {
      return listMyWatchHistory();
    },

    async upsertWatchHistory(
      annictWorkId: number,
      data: Pick<NewWatchHistory, "state">,
    ): Promise<{ entry: WatchHistory; changed: boolean }> {
      const now = new Date();
      const updated = await db
        .update(watchHistory)
        .set({ ...data, updatedAt: now })
        .where(
          and(
            eq(watchHistory.userId, currentUserId),
            eq(watchHistory.annictWorkId, annictWorkId),
            ne(watchHistory.state, data.state),
          ),
        );
      let changed = updated.meta.changes === 1;
      if (!changed) {
        const inserted = await db
          .insert(watchHistory)
          .values({
            userId: currentUserId,
            annictWorkId,
            ...data,
            updatedAt: now,
          })
          .onConflictDoNothing();
        changed = inserted.meta.changes === 1;
      }
      const entry = await db.query.watchHistory.findFirst({
        where: (t, { and: and_, eq: eq_ }) =>
          and_(eq_(t.userId, currentUserId), eq_(t.annictWorkId, annictWorkId)),
      });
      if (!entry) throw new Error("視聴履歴の更新に失敗しました");
      return { entry, changed };
    },

    async replaceMyWatchHistory(
      entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
    ): Promise<void> {
      await applyWatchHistoryDiff(entries);
    },

    async syncMyLibraryFromAnnict(
      works: NewAnnictWork[],
      entries: Pick<NewWatchHistory, "annictWorkId" | "state">[],
      complete = true,
      clearedIds: number[] = [],
    ): Promise<WatchHistoryWithWork[]> {
      const worksRepo = worksRepository(db);

      const workRows = [
        ...new Map(
          works
            .filter(
              (w): w is NewAnnictWork & { annictWorkId: number } =>
                w.annictWorkId != null,
            )
            .map((w) => [w.annictWorkId, w]),
        ).values(),
      ];

      const cached: AnnictWork[] = [];
      for (let i = 0; i < workRows.length; i += ID_CHUNK) {
        cached.push(
          ...(await worksRepo.getAnnictWorksByIds(
            workRows.slice(i, i + ID_CHUNK).map((w) => w.annictWorkId),
          )),
        );
      }
      const cachedById = new Map(cached.map((w) => [w.annictWorkId, w]));
      await worksRepo.upsertAnnictWorks(
        workRows.filter(
          (w) => !isUnchangedCachedWork(w, cachedById.get(w.annictWorkId)),
        ),
      );

      await applyWatchHistoryDiff(entries, complete, clearedIds);

      return listMyWatchHistory();
    },

    async deleteWatchHistory(annictWorkId: number): Promise<void> {
      await db
        .delete(watchHistory)
        .where(
          and(
            eq(watchHistory.userId, currentUserId),
            eq(watchHistory.annictWorkId, annictWorkId),
          ),
        );
    },

    async getMyWatchHistoryShareToken(): Promise<string | null> {
      const row = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { watchHistoryShareToken: true },
      });
      return row?.watchHistoryShareToken ?? null;
    },

    async shareMyWatchHistory(): Promise<string | undefined> {
      const user = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { id: true, watchHistoryShareToken: true },
      });
      if (!user) return undefined;
      if (user.watchHistoryShareToken) return user.watchHistoryShareToken;

      await db
        .update(users)
        .set({ watchHistoryShareToken: crypto.randomUUID() })
        .where(
          and(eq(users.id, user.id), isNull(users.watchHistoryShareToken)),
        );
      const updated = await db.query.users.findFirst({
        where: eq(users.id, user.id),
        columns: { watchHistoryShareToken: true },
      });
      return updated?.watchHistoryShareToken ?? undefined;
    },

    async unshareMyWatchHistory(): Promise<boolean> {
      const user = await db.query.users.findFirst({
        where: eq(users.id, currentUserId),
        columns: { id: true },
      });
      if (!user) return false;
      await db
        .update(users)
        .set({ watchHistoryShareToken: null })
        .where(eq(users.id, user.id));
      return true;
    },
  };
}
