import { describe, it, expect, beforeEach } from "vitest";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { setupTestDb } from "../../test-utils/setup-db";
import { watchHistoryRepository } from "./repository";
import { worksRepository } from "../works/repository";
import {
  annictWorks,
  users,
  watchHistory as watchHistoryTable,
} from "@api/db/schema";

const USER_ID = "user_testuser001";
const ANOTHER_USER_ID = "user_testuser002";
const WORK_ID_1 = 1001;
const WORK_ID_2 = 1002;

describe("watchHistoryRepository", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);

    const now = new Date();
    await db.insert(users).values([
      {
        id: USER_ID,
        username: "テストユーザー",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: ANOTHER_USER_ID,
        username: "別のユーザー",
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.insert(annictWorks).values([
      {
        annictWorkId: WORK_ID_1,
        title: "進撃の巨人",
        seasonName: "2013-spring",
        seasonYear: 2013,
        updatedAt: now,
      },
      {
        annictWorkId: WORK_ID_2,
        title: "鬼滅の刃",
        seasonName: "2019-spring",
        seasonYear: 2019,
        updatedAt: now,
      },
    ]);
  });

  describe("視聴履歴操作", () => {
    it("視聴履歴を追加・取得できる", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(1);
      expect(history[0]?.annictWorkId).toBe(WORK_ID_1);
      expect(history[0]?.state).toBe("WATCHING");
      expect(history[0]?.title).toBe("進撃の巨人");
    });

    it("視聴履歴を更新できる（upsert）", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHED" });

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(1);
      expect(history[0]?.state).toBe("WATCHED");
    });

    it("他ユーザーの視聴履歴は取得されない", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const anotherRepo = watchHistoryRepository(db, ANOTHER_USER_ID);

      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });
      await anotherRepo.upsertWatchHistory(WORK_ID_2, { state: "WATCHED" });

      const myHistory = await repo.getMyWatchHistory();
      expect(myHistory).toHaveLength(1);
      expect(myHistory[0]?.annictWorkId).toBe(WORK_ID_1);
    });

    it("視聴履歴を削除できる", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });
      await repo.deleteWatchHistory(WORK_ID_1);

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(0);
    });

    it("視聴履歴を全置換できる（replaceMyWatchHistory）", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });

      await repo.replaceMyWatchHistory([
        { annictWorkId: WORK_ID_1, state: "WATCHED" },
        { annictWorkId: WORK_ID_2, state: "WANNA_WATCH" },
      ]);

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(2);
      const work1 = history.find((h) => h.annictWorkId === WORK_ID_1);
      const work2 = history.find((h) => h.annictWorkId === WORK_ID_2);
      expect(work1?.state).toBe("WATCHED");
      expect(work2?.state).toBe("WANNA_WATCH");
    });

    it("replaceMyWatchHistory: 空配列で全削除できる", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });
      await repo.replaceMyWatchHistory([]);

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(0);
    });

    it("syncMyLibraryFromAnnict: 未登録作品を annict_works に upsert しつつ全置換できる", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const worksRepo = worksRepository(db);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });

      const now = new Date();
      const NEW_WORK_ID = 2001;

      const STALE_WORK_ID = 2999;
      await worksRepo.upsertAnnictWork({
        annictWorkId: STALE_WORK_ID,
        title: "削除される作品",
        updatedAt: now,
      });
      await repo.upsertWatchHistory(STALE_WORK_ID, { state: "WATCHING" });

      const result = await repo.syncMyLibraryFromAnnict(
        [
          {
            annictWorkId: WORK_ID_1,
            title: "進撃の巨人",
            seasonName: "2013-spring",
            seasonYear: 2013,
            updatedAt: now,
          },
          {
            annictWorkId: NEW_WORK_ID,
            title: "新規作品",
            seasonName: "2026-spring",
            seasonYear: 2026,
            updatedAt: now,
          },
        ],
        [
          { annictWorkId: WORK_ID_1, state: "WATCHED" },
          { annictWorkId: NEW_WORK_ID, state: "WANNA_WATCH" },
        ],
      );

      expect(result).toHaveLength(2);

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(2);
      expect(history.find((h) => h.annictWorkId === WORK_ID_1)?.state).toBe(
        "WATCHED",
      );
      expect(history.find((h) => h.annictWorkId === NEW_WORK_ID)?.state).toBe(
        "WANNA_WATCH",
      );
      expect(
        history.find((h) => h.annictWorkId === STALE_WORK_ID),
      ).toBeUndefined();

      const cached = await worksRepo.getAnnictWorkById(NEW_WORK_ID);
      expect(cached?.title).toBe("新規作品");
    });

    it("syncMyLibraryFromAnnict: works のみ・履歴 0 件でも作品キャッシュは更新される", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const worksRepo = worksRepository(db);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });

      const now = new Date();
      const NEW_WORK_ID = 2002;
      const result = await repo.syncMyLibraryFromAnnict(
        [
          {
            annictWorkId: NEW_WORK_ID,
            title: "状態なし作品",
            updatedAt: now,
          },
        ],
        [],
      );

      expect(result).toHaveLength(0);
      expect(await repo.getMyWatchHistory()).toHaveLength(0);
      expect((await worksRepo.getAnnictWorkById(NEW_WORK_ID))?.title).toBe(
        "状態なし作品",
      );
    });

    it("syncMyLibraryFromAnnict: 部分取得（complete=false）では欠けた既存行を残しつつ、取得できた追加分は反映する", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });
      await repo.upsertWatchHistory(WORK_ID_2, { state: "WATCHED" });

      const now = new Date();
      const MISSING_WORK_ID = 2999;
      await worksRepository(db).upsertAnnictWork({
        annictWorkId: MISSING_WORK_ID,
        title: "取得不能な作品",
        updatedAt: now,
      });
      await repo.upsertWatchHistory(MISSING_WORK_ID, { state: "WATCHING" });

      const result = await repo.syncMyLibraryFromAnnict(
        [
          {
            annictWorkId: WORK_ID_1,
            title: "進撃の巨人",
            seasonName: "2013-spring",
            seasonYear: 2013,
            updatedAt: now,
          },
        ],
        [{ annictWorkId: WORK_ID_1, state: "WATCHED" }],
        false,
      );

      expect(result).toHaveLength(3);
      const history = await repo.getMyWatchHistory();
      expect(history.find((h) => h.annictWorkId === WORK_ID_1)?.state).toBe(
        "WATCHED",
      );
      expect(history.find((h) => h.annictWorkId === WORK_ID_2)?.state).toBe(
        "WATCHED",
      );
      expect(
        history.find((h) => h.annictWorkId === MISSING_WORK_ID)?.state,
      ).toBe("WATCHING");
    });

    it("syncMyLibraryFromAnnict: 部分取得（complete=false）でも解除が確定した作品の行は消す", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      await repo.upsertWatchHistory(WORK_ID_1, { state: "WATCHING" });
      await repo.upsertWatchHistory(WORK_ID_2, { state: "WATCHING" });

      const now = new Date();
      const result = await repo.syncMyLibraryFromAnnict(
        [
          {
            annictWorkId: WORK_ID_1,
            title: "進撃の巨人",
            seasonName: "2013-spring",
            seasonYear: 2013,
            updatedAt: now,
          },
        ],
        [],
        false,
        [WORK_ID_1],
      );

      expect(result).toHaveLength(1);
      const history = await repo.getMyWatchHistory();
      expect(history.find((h) => h.annictWorkId === WORK_ID_1)).toBeUndefined();
      expect(history.find((h) => h.annictWorkId === WORK_ID_2)?.state).toBe(
        "WATCHING",
      );
    });

    it("syncMyLibraryFromAnnict: 変化が無い同期では watch_history / annict_works を書き直さない", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const worksRepo = worksRepository(db);
      const past = new Date("2024-01-01T00:00:00Z");

      await db
        .update(annictWorks)
        .set({ updatedAt: past })
        .where(eq(annictWorks.annictWorkId, WORK_ID_1));
      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: WORK_ID_1,
        state: "WATCHING",
        updatedAt: past,
      });

      const result = await repo.syncMyLibraryFromAnnict(
        [
          {
            annictWorkId: WORK_ID_1,
            nodeId: null,
            malAnimeId: null,
            title: "進撃の巨人",
            titleKana: null,
            titleEn: null,
            seasonName: "2013-spring",
            seasonYear: 2013,
            imageUrl: null,
            updatedAt: new Date(),
          },
        ],
        [{ annictWorkId: WORK_ID_1, state: "WATCHING" }],
      );

      expect(result).toHaveLength(1);
      expect(result[0]?.updatedAt).toEqual(past);
      expect((await worksRepo.getAnnictWorkById(WORK_ID_1))?.updatedAt).toEqual(
        past,
      );
    });

    it("syncMyLibraryFromAnnict: 差分（追加・state 変更・削除）だけが書き込まれる", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const worksRepo = worksRepository(db);
      const past = new Date("2024-01-01T00:00:00Z");
      const STALE_WORK_ID = 2999;
      const NEW_WORK_ID = 2001;

      await db.update(annictWorks).set({ updatedAt: past });
      await worksRepo.upsertAnnictWork({
        annictWorkId: STALE_WORK_ID,
        title: "削除される作品",
        updatedAt: past,
      });
      await db.insert(watchHistoryTable).values([
        {
          userId: USER_ID,
          annictWorkId: WORK_ID_1,
          state: "WATCHING",
          updatedAt: past,
        },
        {
          userId: USER_ID,
          annictWorkId: WORK_ID_2,
          state: "WATCHED",
          updatedAt: past,
        },
        {
          userId: USER_ID,
          annictWorkId: STALE_WORK_ID,
          state: "WATCHING",
          updatedAt: past,
        },
      ]);

      const workMeta = (annictWorkId: number, title: string) => ({
        annictWorkId,
        nodeId: null,
        malAnimeId: null,
        title,
        titleKana: null,
        titleEn: null,
        seasonName: null,
        seasonYear: null,
        imageUrl: null,
        updatedAt: new Date(),
      });
      await repo.syncMyLibraryFromAnnict(
        [
          {
            ...workMeta(WORK_ID_1, "進撃の巨人"),
            seasonName: "2013-spring",
            seasonYear: 2013,
          },
          {
            ...workMeta(WORK_ID_2, "鬼滅の刃"),
            seasonName: "2019-spring",
            seasonYear: 2019,
          },
          workMeta(NEW_WORK_ID, "新規作品"),
        ],
        [
          { annictWorkId: WORK_ID_1, state: "WATCHED" },
          { annictWorkId: WORK_ID_2, state: "WATCHED" },
          { annictWorkId: NEW_WORK_ID, state: "WANNA_WATCH" },
        ],
      );

      const history = await repo.getMyWatchHistory();
      const w1 = history.find((h) => h.annictWorkId === WORK_ID_1);
      const w2 = history.find((h) => h.annictWorkId === WORK_ID_2);
      const stale = history.find((h) => h.annictWorkId === STALE_WORK_ID);
      const added = history.find((h) => h.annictWorkId === NEW_WORK_ID);

      expect(w1?.state).toBe("WATCHED");
      expect(w1?.updatedAt.getTime()).toBeGreaterThan(past.getTime());
      expect(w2?.state).toBe("WATCHED");
      expect(w2?.updatedAt).toEqual(past);
      expect(stale).toBeUndefined();
      expect(added?.state).toBe("WANNA_WATCH");
    });

    it("syncMyLibraryFromAnnict: 作品メタが変わった作品だけ annict_works を書き直す", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const worksRepo = worksRepository(db);
      const past = new Date("2024-01-01T00:00:00Z");

      await db.update(annictWorks).set({ updatedAt: past });

      await repo.syncMyLibraryFromAnnict(
        [
          {
            annictWorkId: WORK_ID_1,
            nodeId: null,
            malAnimeId: null,
            title: "進撃の巨人 改題",
            titleKana: null,
            titleEn: null,
            seasonName: "2013-spring",
            seasonYear: 2013,
            imageUrl: null,
            updatedAt: new Date(),
          },
          {
            annictWorkId: WORK_ID_2,
            nodeId: null,
            malAnimeId: null,
            title: "鬼滅の刃",
            titleKana: null,
            titleEn: null,
            seasonName: "2019-spring",
            seasonYear: 2019,
            imageUrl: null,
            updatedAt: new Date(),
          },
        ],
        [],
      );

      const w1 = await worksRepo.getAnnictWorkById(WORK_ID_1);
      const w2 = await worksRepo.getAnnictWorkById(WORK_ID_2);
      expect(w1?.title).toBe("進撃の巨人 改題");
      expect(w1?.updatedAt.getTime()).toBeGreaterThan(past.getTime());
      expect(w2?.updatedAt).toEqual(past);
    });

    it("replaceMyWatchHistory: 変化が無ければ行を書き直さない", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const past = new Date("2024-01-01T00:00:00Z");

      await db.insert(watchHistoryTable).values({
        userId: USER_ID,
        annictWorkId: WORK_ID_1,
        state: "WATCHING",
        updatedAt: past,
      });

      await repo.replaceMyWatchHistory([
        { annictWorkId: WORK_ID_1, state: "WATCHING" },
      ]);

      const history = await repo.getMyWatchHistory();
      expect(history).toHaveLength(1);
      expect(history[0]?.updatedAt).toEqual(past);
    });

    it("syncMyLibraryFromAnnict: チャンク境界を跨ぐ大量データを全件同期できる", async () => {
      const repo = watchHistoryRepository(db, USER_ID);
      const worksRepo = worksRepository(db);
      const now = new Date();

      const COUNT = 250;
      const works = Array.from({ length: COUNT }, (_, i) => ({
        annictWorkId: 5000 + i,
        title: `作品${i}`,
        updatedAt: now,
      }));
      const entries: Parameters<typeof repo.syncMyLibraryFromAnnict>[1] =
        works.map((w, i) => ({
          annictWorkId: w.annictWorkId,
          state: i % 2 === 0 ? "WATCHING" : "WATCHED",
        }));

      const result = await repo.syncMyLibraryFromAnnict(works, entries);

      expect(result).toHaveLength(COUNT);
      expect(await repo.getMyWatchHistory()).toHaveLength(COUNT);
      expect((await worksRepo.getAnnictWorkById(5000 + COUNT - 1))?.title).toBe(
        `作品${COUNT - 1}`,
      );
    });
  });
});
