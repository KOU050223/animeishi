import { and, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleDb } from "@api/db/client";
import {
  annictWorks,
  annictCharacters,
  annictWorkCasts,
  workTitleAliases,
} from "@api/db/schema";
import { normalizeSearchText } from "@animeishi/shared";
import { normalizeAnnictSeasonName } from "@api/lib/annict/client";
import { IMAGE_SOURCE_BLOCKED } from "@api/lib/catalog/imageFallback";
import type {
  AnnictWork,
  NewAnnictWork,
  AnnictCharacter,
  NewAnnictCharacter,
  ImageSource,
} from "@api/db/schema";

export type AnnictWorkMeta = {
  title: string;
  titleKana: string | null;
  titleEn: string | null;
  seasonName: string | null;
  seasonYear: number | null;
  imageUrl: string | null;
  resolvedImageUrl: string | null;
  imageSource: ImageSource | null;
  imageR2Key: string | null;
  watchersCount: number | null;
};

function hiraganaToKatakana(value: string): string {
  return value.replace(/[ぁ-ゖ]/g, (m) =>
    String.fromCharCode(m.charCodeAt(0) + 0x60),
  );
}

function annictWorkConflictSet() {
  return {
    nodeId: sql`coalesce(excluded.node_id, ${annictWorks.nodeId})`,
    malAnimeId: sql`coalesce(excluded.mal_anime_id, ${annictWorks.malAnimeId})`,
    resolvedImageUrl: sql`case
      when excluded.mal_anime_id is not null
       and excluded.mal_anime_id is not ${annictWorks.malAnimeId}
      then null
      else coalesce(excluded.resolved_image_url, ${annictWorks.resolvedImageUrl})
    end`,
    imageSource: sql`case
      when excluded.mal_anime_id is not null
       and excluded.mal_anime_id is not ${annictWorks.malAnimeId}
       and ${annictWorks.imageSource} is not ${sql.raw(`'${IMAGE_SOURCE_BLOCKED}'`)}
      then null
      else coalesce(excluded.image_source, ${annictWorks.imageSource})
    end`,
    resolvedAt: sql`case
      when excluded.mal_anime_id is not null
       and excluded.mal_anime_id is not ${annictWorks.malAnimeId}
      then null
      else coalesce(excluded.resolved_at, ${annictWorks.resolvedAt})
    end`,
    imageFallbackAttemptedAt: sql`case
      when excluded.mal_anime_id is not null
       and excluded.mal_anime_id is not ${annictWorks.malAnimeId}
      then null
      else coalesce(excluded.image_fallback_attempted_at, ${annictWorks.imageFallbackAttemptedAt})
    end`,
    kitsuAnimeId: sql`coalesce(excluded.kitsu_anime_id, ${annictWorks.kitsuAnimeId})`,
    malSearchAttemptedAt: sql`case
      when excluded.title is not ${annictWorks.title}
        or excluded.title_en is not ${annictWorks.titleEn}
        or excluded.season_year is not ${annictWorks.seasonYear}
      then null
      else ${annictWorks.malSearchAttemptedAt}
    end`,
    title: sql`excluded.title`,
    titleKana: sql`excluded.title_kana`,
    titleEn: sql`excluded.title_en`,
    seasonName: sql`excluded.season_name`,
    seasonYear: sql`excluded.season_year`,
    imageUrl: sql`excluded.image_url`,
    watchersCount: sql`coalesce(excluded.watchers_count, ${annictWorks.watchersCount})`,
    genres: sql`case
      when (excluded.mal_anime_id is not null
        and excluded.mal_anime_id is not ${annictWorks.malAnimeId})
        or (excluded.kitsu_anime_id is not null
        and excluded.kitsu_anime_id is not ${annictWorks.kitsuAnimeId})
      then null
      else ${annictWorks.genres}
    end`,
    genresFetchedAt: sql`case
      when (excluded.mal_anime_id is not null
        and excluded.mal_anime_id is not ${annictWorks.malAnimeId})
        or (excluded.kitsu_anime_id is not null
        and excluded.kitsu_anime_id is not ${annictWorks.kitsuAnimeId})
      then null
      else ${annictWorks.genresFetchedAt}
    end`,
    genresAttemptedAt: sql`case
      when (excluded.mal_anime_id is not null
        and excluded.mal_anime_id is not ${annictWorks.malAnimeId})
        or (excluded.kitsu_anime_id is not null
        and excluded.kitsu_anime_id is not ${annictWorks.kitsuAnimeId})
      then null
      else ${annictWorks.genresAttemptedAt}
    end`,
    updatedAt: sql`excluded.updated_at`,
  };
}

export function isUnchangedCachedWork(
  row: Pick<
    NewAnnictWork,
    | "nodeId"
    | "malAnimeId"
    | "title"
    | "titleKana"
    | "titleEn"
    | "seasonName"
    | "seasonYear"
    | "imageUrl"
    | "watchersCount"
  >,
  cached: AnnictWork | undefined,
): boolean {
  if (!cached) return false;
  return (
    (row.nodeId == null || row.nodeId === cached.nodeId) &&
    (row.malAnimeId == null || row.malAnimeId === cached.malAnimeId) &&
    row.title === cached.title &&
    row.titleKana === cached.titleKana &&
    row.titleEn === cached.titleEn &&
    row.seasonName === cached.seasonName &&
    row.seasonYear === cached.seasonYear &&
    row.imageUrl === cached.imageUrl &&
    (row.watchersCount == null || row.watchersCount === cached.watchersCount)
  );
}

function notBlockedImageSource() {
  return or(
    isNull(annictWorks.imageSource),
    ne(annictWorks.imageSource, IMAGE_SOURCE_BLOCKED),
  );
}

function withNormalizedSeasonName(data: NewAnnictWork): NewAnnictWork {
  return {
    ...data,
    seasonName: normalizeAnnictSeasonName(
      data.seasonName ?? null,
      data.seasonYear ?? null,
    ),
  };
}

// 1 行あたりのバインド変数 = カラム数。D1 上限 100 を下回るよう余裕を持たせる。
// annict_works は 22 カラム（genres / genres_fetched_at / genres_attempted_at
// 追加後）なので 4 行 × 22 = 88 変数 < 100。これ以上カラムが増える場合は
// チャンクを絞ること。
const ANNICT_WORK_UPSERT_CHUNK = 4;

const RESOLVED_IMAGE_UPDATE_BATCH = 50;

export function worksRepository(db: DrizzleDb) {
  return {
    async getAnnictWorkById(
      annictWorkId: number,
    ): Promise<AnnictWork | undefined> {
      return db.query.annictWorks.findFirst({
        where: eq(annictWorks.annictWorkId, annictWorkId),
      });
    },

    async getAnnictWorksByIds(annictWorkIds: number[]): Promise<AnnictWork[]> {
      if (annictWorkIds.length === 0) return [];
      return db.query.annictWorks.findMany({
        where: inArray(annictWorks.annictWorkId, annictWorkIds),
      });
    },

    /**
     * title 指定時は title / titleKana / titleEn の部分一致で絞り込む
     * （部分一致は instr。D1 の LIKE パターン上限・ワイルドカード解釈を
     * 避けるため。features/import/localSearch.ts と同じ理由）。
     */
    async searchAnnictWorkCandidates(params: {
      title?: string | undefined;
      limit: number;
    }): Promise<AnnictWork[]> {
      const query = params.title?.replace(/\p{Cc}/gu, "").trim();
      const where = query
        ? or(
            sql`instr(${annictWorks.title}, ${query}) > 0`,
            sql`instr(${annictWorks.titleKana}, ${hiraganaToKatakana(query)}) > 0`,
            sql`instr(lower(${annictWorks.titleEn}), ${query.toLowerCase()}) > 0`,
          )
        : undefined;
      return db.query.annictWorks.findMany({
        where,
        orderBy: [desc(annictWorks.watchersCount), annictWorks.annictWorkId],
        limit: params.limit,
      });
    },

    async upsertAnnictWork(data: NewAnnictWork): Promise<void> {
      await db
        .insert(annictWorks)
        .values(withNormalizedSeasonName(data))
        .onConflictDoUpdate({
          target: annictWorks.annictWorkId,
          set: annictWorkConflictSet(),
        });
    },

    async upsertAnnictWorks(data: NewAnnictWork[]): Promise<void> {
      const queries: BatchItem<"sqlite">[] = [];
      for (let i = 0; i < data.length; i += ANNICT_WORK_UPSERT_CHUNK) {
        queries.push(
          db
            .insert(annictWorks)
            .values(
              data
                .slice(i, i + ANNICT_WORK_UPSERT_CHUNK)
                .map(withNormalizedSeasonName),
            )
            .onConflictDoUpdate({
              target: annictWorks.annictWorkId,
              set: annictWorkConflictSet(),
            }),
        );
      }
      if (queries.length === 0) return;
      await db.batch(
        queries as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
      );
    },

    async updateResolvedImage(
      annictWorkId: number,
      data: {
        resolvedImageUrl: string | null;
        imageSource: ImageSource;
        resolvedAt: Date;
      },
    ): Promise<void> {
      await db
        .update(annictWorks)
        .set({
          resolvedImageUrl: data.resolvedImageUrl,
          imageSource: data.imageSource,
          resolvedAt: data.resolvedAt,
          imageFallbackAttemptedAt: null,
        })
        .where(
          and(
            eq(annictWorks.annictWorkId, annictWorkId),
            notBlockedImageSource(),
          ),
        );
    },

    async updateResolvedImages(
      updates: {
        annictWorkId: number;
        resolvedImageUrl: string | null;
        imageSource: ImageSource;
        resolvedAt: Date;
      }[],
    ): Promise<void> {
      const queries: BatchItem<"sqlite">[] = updates.map((u) =>
        db
          .update(annictWorks)
          .set({
            resolvedImageUrl: u.resolvedImageUrl,
            imageSource: u.imageSource,
            resolvedAt: u.resolvedAt,
            imageFallbackAttemptedAt: null,
          })
          .where(
            and(
              eq(annictWorks.annictWorkId, u.annictWorkId),
              notBlockedImageSource(),
            ),
          ),
      );
      for (let i = 0; i < queries.length; i += RESOLVED_IMAGE_UPDATE_BATCH) {
        const chunk = queries.slice(i, i + RESOLVED_IMAGE_UPDATE_BATCH);
        await db.batch(
          chunk as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
        );
      }
    },

    /**
     * D1 のバインド上限（100 変数）対策で
     * 90 件ずつ分割する。
     */
    async markImageFallbackAttempted(
      annictWorkIds: number[],
      at: Date,
    ): Promise<void> {
      for (let i = 0; i < annictWorkIds.length; i += 90) {
        const chunk = annictWorkIds.slice(i, i + 90);
        await db
          .update(annictWorks)
          .set({ imageFallbackAttemptedAt: at })
          .where(
            and(
              inArray(annictWorks.annictWorkId, chunk),
              or(
                isNull(annictWorks.imageSource),
                eq(annictWorks.imageSource, "none"),
              ),
            ),
          );
      }
    },

    async getPendingImageFallbackWorks(
      limit: number,
      attemptedStaleBefore: Date,
      noneResolvedStaleBefore: Date,
    ): Promise<
      {
        annictWorkId: number;
        malAnimeId: number | null;
        kitsuAnimeId: number | null;
      }[]
    > {
      const safeLimit = Math.max(0, Math.min(Math.trunc(limit), 100));
      if (safeLimit === 0) return [];

      const rows = await db
        .select({
          annictWorkId: annictWorks.annictWorkId,
          malAnimeId: annictWorks.malAnimeId,
          kitsuAnimeId: annictWorks.kitsuAnimeId,
        })
        .from(annictWorks)
        .where(
          and(
            sql`
          (${annictWorks.malAnimeId} is not null
           or ${annictWorks.kitsuAnimeId} is not null)
        `,
            // 下の複合条件から論理的には含意されるが、部分インデックス
            // annict_works_pending_image_idx を SQLite が使える形にするため
            // 単独の項としても置く（含意の形が複合だとインデックスが
            // 選ばれないことをローカルで確認済み。issue #704）。
            or(
              isNull(annictWorks.imageSource),
              eq(annictWorks.imageSource, "none"),
            ),
            or(
              isNull(annictWorks.imageSource),
              and(
                eq(annictWorks.imageSource, "none"),
                or(
                  isNull(annictWorks.resolvedAt),
                  lt(annictWorks.resolvedAt, noneResolvedStaleBefore),
                ),
              ),
            ),
            or(
              isNull(annictWorks.imageFallbackAttemptedAt),
              lt(annictWorks.imageFallbackAttemptedAt, attemptedStaleBefore),
            ),
          ),
        )
        .orderBy(desc(annictWorks.updatedAt))
        .limit(safeLimit);

      return rows.flatMap((row) =>
        row.malAnimeId == null && row.kitsuAnimeId == null
          ? []
          : [
              {
                annictWorkId: row.annictWorkId,
                malAnimeId: row.malAnimeId,
                kitsuAnimeId: row.kitsuAnimeId,
              },
            ],
      );
    },

    async getAnnictCharactersByIds(
      annictCharacterIds: number[],
    ): Promise<AnnictCharacter[]> {
      if (annictCharacterIds.length === 0) return [];
      return db.query.annictCharacters.findMany({
        where: inArray(annictCharacters.annictCharacterId, annictCharacterIds),
      });
    },

    /**
     * 6 カラム × 15 行 = 90 変数で D1 のバインド上限を下回るようチャンクする。
     */
    async upsertAnnictCharacters(data: NewAnnictCharacter[]): Promise<void> {
      const CHUNK = 15;
      const queries: BatchItem<"sqlite">[] = [];
      for (let i = 0; i < data.length; i += CHUNK) {
        queries.push(
          db
            .insert(annictCharacters)
            .values(data.slice(i, i + CHUNK))
            .onConflictDoUpdate({
              target: annictCharacters.annictCharacterId,
              set: {
                name: sql`excluded.name`,
                nameKana: sql`coalesce(excluded.name_kana, ${annictCharacters.nameKana})`,
                nameEn: sql`coalesce(excluded.name_en, ${annictCharacters.nameEn})`,
                imageUrl: sql`coalesce(excluded.image_url, ${annictCharacters.imageUrl})`,
                updatedAt: sql`excluded.updated_at`,
              },
            }),
        );
      }
      if (queries.length === 0) return;
      await db.batch(
        queries as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
      );
    },

    /**
     * 3 カラム × 30 行 = 90 変数で D1 のバインド上限を下回るようチャンクする。
     */
    async upsertAnnictWorkCasts(
      annictWorkId: number,
      casts: { annictCharacterId: number; sortNumber: number }[],
    ): Promise<void> {
      const CHUNK = 30;
      for (let i = 0; i < casts.length; i += CHUNK) {
        await db
          .insert(annictWorkCasts)
          .values(
            casts.slice(i, i + CHUNK).map((cast) => ({
              annictWorkId,
              annictCharacterId: cast.annictCharacterId,
              sortNumber: cast.sortNumber,
            })),
          )
          .onConflictDoUpdate({
            target: [
              annictWorkCasts.annictWorkId,
              annictWorkCasts.annictCharacterId,
            ],
            set: {
              sortNumber: sql`min(${annictWorkCasts.sortNumber}, excluded.sort_number)`,
            },
          });
      }
    },

    async getAnnictWorkCastIds(annictWorkId: number): Promise<Set<number>> {
      const rows = await db
        .select({ id: annictWorkCasts.annictCharacterId })
        .from(annictWorkCasts)
        .where(eq(annictWorkCasts.annictWorkId, annictWorkId));
      return new Set(rows.map((r) => r.id));
    },

    /** 取り込んだ画像も確認済みの Annict URL も無かったことにする（次回は取り直す）。 */
    async clearImageRecords(
      annictWorkId: number,
      attemptedAt: Date,
    ): Promise<void> {
      await db
        .update(annictWorks)
        .set({
          imageR2Key: null,
          verifiedAnnictImageUrl: null,
          imageR2AttemptedAt: attemptedAt,
        })
        .where(eq(annictWorks.annictWorkId, annictWorkId));
    },

    /** 到達を確認した Annict の画像 URL を記録する。解決元が変わっていたら書かない。 */
    async linkVerifiedAnnictImageUrl(
      annictWorkId: number,
      url: string,
      attemptedAt: Date,
      expectedImageSource: ImageSource | null,
    ): Promise<boolean> {
      const updated = await db
        .update(annictWorks)
        .set({
          imageR2Key: null,
          verifiedAnnictImageUrl: url,
          imageR2AttemptedAt: attemptedAt,
        })
        .where(
          and(
            eq(annictWorks.annictWorkId, annictWorkId),
            sql`${annictWorks.imageSource} is ${expectedImageSource}`,
          ),
        )
        .returning({ annictWorkId: annictWorks.annictWorkId });
      return updated.length > 0;
    },

    async linkImageR2Key(
      annictWorkId: number,
      key: string,
      attemptedAt: Date,
      expectedImageSource: ImageSource | null,
    ): Promise<boolean> {
      const updated = await db
        .update(annictWorks)
        .set({
          imageR2Key: key,
          verifiedAnnictImageUrl: null,
          imageR2AttemptedAt: attemptedAt,
        })
        .where(
          and(
            eq(annictWorks.annictWorkId, annictWorkId),
            sql`${annictWorks.imageSource} is ${expectedImageSource}`,
          ),
        )
        .returning({ annictWorkId: annictWorks.annictWorkId });
      return updated.length > 0;
    },

    async markImageR2Attempted(annictWorkId: number, at: Date): Promise<void> {
      await db
        .update(annictWorks)
        .set({ imageR2AttemptedAt: at })
        .where(eq(annictWorks.annictWorkId, annictWorkId));
    },

    async getMalSearchTargets(
      limit: number,
      attemptedStaleBefore: Date,
    ): Promise<
      {
        annictWorkId: number;
        title: string;
        titleEn: string | null;
        seasonYear: number | null;
      }[]
    > {
      const safeLimit = Math.max(0, Math.min(Math.trunc(limit), 50));
      if (safeLimit === 0) return [];
      return db
        .select({
          annictWorkId: annictWorks.annictWorkId,
          title: annictWorks.title,
          titleEn: annictWorks.titleEn,
          seasonYear: annictWorks.seasonYear,
        })
        .from(annictWorks)
        .where(
          and(
            isNull(annictWorks.malAnimeId),
            sql`trim(${annictWorks.title}) <> ''`,
            or(
              isNull(annictWorks.malSearchAttemptedAt),
              lt(annictWorks.malSearchAttemptedAt, attemptedStaleBefore),
            ),
          ),
        )
        .orderBy(desc(annictWorks.updatedAt))
        .limit(safeLimit);
    },

    async updateMalAnimeIdFromSearch(
      annictWorkId: number,
      malAnimeId: number,
      kitsuAnimeId: number | null,
      at: Date,
    ): Promise<void> {
      await db
        .update(annictWorks)
        .set({
          malAnimeId,
          kitsuAnimeId,
          malSearchAttemptedAt: at,
          imageFallbackAttemptedAt: null,
          imageR2AttemptedAt: null,
          imageSource: sql`case when ${annictWorks.imageSource} = 'none' then null else ${annictWorks.imageSource} end`,
          resolvedAt: sql`case when ${annictWorks.imageSource} = 'none' then null else ${annictWorks.resolvedAt} end`,
          genres: null,
          genresFetchedAt: null,
          genresAttemptedAt: null,
        })
        .where(
          and(
            eq(annictWorks.annictWorkId, annictWorkId),
            isNull(annictWorks.malAnimeId),
          ),
        );
    },

    async updateKitsuAnimeIdFromSearch(
      annictWorkId: number,
      kitsuAnimeId: number,
      at: Date,
    ): Promise<void> {
      await db
        .update(annictWorks)
        .set({
          kitsuAnimeId,
          malSearchAttemptedAt: at,
          imageFallbackAttemptedAt: null,
          imageR2AttemptedAt: null,
          imageSource: sql`case when ${annictWorks.imageSource} = 'none' then null else ${annictWorks.imageSource} end`,
          resolvedAt: sql`case when ${annictWorks.imageSource} = 'none' then null else ${annictWorks.resolvedAt} end`,
          genres: null,
          genresFetchedAt: null,
          genresAttemptedAt: null,
        })
        .where(
          and(
            eq(annictWorks.annictWorkId, annictWorkId),
            isNull(annictWorks.malAnimeId),
          ),
        );
    },

    async markMalSearchAttempted(
      annictWorkIds: number[],
      at: Date,
    ): Promise<void> {
      for (let i = 0; i < annictWorkIds.length; i += 90) {
        await db
          .update(annictWorks)
          .set({ malSearchAttemptedAt: at })
          .where(
            inArray(annictWorks.annictWorkId, annictWorkIds.slice(i, i + 90)),
          );
      }
    },

    async getPendingGenreWorks(
      limit: number,
      attemptedStaleBefore: Date,
      emptyGenresStaleBefore: Date,
    ): Promise<
      {
        annictWorkId: number;
        malAnimeId: number | null;
        kitsuAnimeId: number | null;
      }[]
    > {
      const safeLimit = Math.max(0, Math.min(Math.trunc(limit), 100));
      if (safeLimit === 0) return [];

      return db
        .select({
          annictWorkId: annictWorks.annictWorkId,
          malAnimeId: annictWorks.malAnimeId,
          kitsuAnimeId: annictWorks.kitsuAnimeId,
        })
        .from(annictWorks)
        .where(
          and(
            or(
              sql`${annictWorks.malAnimeId} is not null`,
              sql`${annictWorks.kitsuAnimeId} is not null`,
            ),
            // 部分インデックス annict_works_pending_genre_idx に対応する
            // 単独項（下の条件はこの項の部分集合を表す。issue #704）。
            or(isNull(annictWorks.genres), sql`${annictWorks.genres} = '[]'`),
            // 「genres is null でクールダウン切れ」∨「genres='[]' で
            // クールダウン切れ かつ fetched が TTL 切れ」を、単独項の前提
            // （genres is null or genres='[]'）の下で畳み込むと次の 2 項になる。
            // 元の (A∧B)∨(C∧B∧D) のネストした OR-of-AND 形は D1 が internal
            // error を返していたクエリ形なので、条件を単純化しておく（issue #783）。
            or(
              isNull(annictWorks.genresAttemptedAt),
              lt(annictWorks.genresAttemptedAt, attemptedStaleBefore),
            ),
            or(
              isNull(annictWorks.genres),
              isNull(annictWorks.genresFetchedAt),
              lt(annictWorks.genresFetchedAt, emptyGenresStaleBefore),
            ),
          ),
        )
        .orderBy(desc(annictWorks.updatedAt))
        .limit(safeLimit);
    },

    async updateWorkGenres(
      annictWorkId: number,
      genres: string[],
      at: Date,
    ): Promise<void> {
      await db
        .update(annictWorks)
        .set({ genres, genresFetchedAt: at })
        .where(eq(annictWorks.annictWorkId, annictWorkId));
    },

    async findWorkIdsByTitleAlias(normalizedQuery: string): Promise<number[]> {
      const rows = await db
        .selectDistinct({ annictWorkId: workTitleAliases.annictWorkId })
        .from(workTitleAliases)
        .where(eq(workTitleAliases.normalizedAlias, normalizedQuery));
      return rows.map((r) => r.annictWorkId);
    },

    /** 作品のハッシュタグ由来の別名を置き換える。変わっていなければ書き込まない。 */
    async replaceHashtagAlias(
      annictWorkId: number,
      alias: string | null,
    ): Promise<void> {
      const bySource = and(
        eq(workTitleAliases.annictWorkId, annictWorkId),
        eq(workTitleAliases.source, "hashtag"),
      );
      const current = await db
        .select({ alias: workTitleAliases.alias })
        .from(workTitleAliases)
        .where(bySource);
      if (
        alias === null
          ? current.length === 0
          : current.length === 1 && current[0]?.alias === alias
      ) {
        return;
      }
      const remove = db.delete(workTitleAliases).where(bySource);
      if (alias === null) {
        await remove;
        return;
      }
      await db.batch([
        remove,
        db.insert(workTitleAliases).values({
          annictWorkId,
          alias,
          normalizedAlias: normalizeSearchText(alias),
          source: "hashtag",
        }),
      ]);
    },

    async markGenreFetchAttempted(
      annictWorkIds: number[],
      at: Date,
    ): Promise<void> {
      for (let i = 0; i < annictWorkIds.length; i += 90) {
        await db
          .update(annictWorks)
          .set({ genresAttemptedAt: at })
          .where(
            inArray(annictWorks.annictWorkId, annictWorkIds.slice(i, i + 90)),
          );
      }
    },
  };
}

export type WorksRepository = ReturnType<typeof worksRepository>;
