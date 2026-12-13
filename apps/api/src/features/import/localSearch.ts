import { desc, or, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { annictWorks } from "@api/db/schema";
import type { AnnictSearcher, DanimeAnnictWork } from "@animeishi/danime-core";

const LOCAL_SEARCH_MAX_ROWS = 200;

const D1_MAX_BIND_PARAMS = 100;
const LOCAL_SEARCH_COLUMNS = [
  annictWorks.title,
  annictWorks.titleKana,
  annictWorks.titleEn,
] as const;
const LIMIT_BIND_PARAMS = 1;
const LOCAL_SEARCH_MAX_TITLES_PER_QUERY = Math.floor(
  (D1_MAX_BIND_PARAMS - LIMIT_BIND_PARAMS) / LOCAL_SEARCH_COLUMNS.length,
);

const CONTROL_CHARS = /\p{Cc}/gu;

export function createLocalWorkSearcher(
  db: DrizzleDb,
  consume: () => boolean,
): AnnictSearcher {
  const search: AnnictSearcher = async (titles) => {
    const queries = [
      ...new Set(
        titles
          .map((t) => t.replace(CONTROL_CHARS, "").trim())
          .filter((t) => t.length > 0),
      ),
    ];
    if (queries.length === 0) return [];
    if (!consume()) return null;

    // Annict の部分一致（title_or_title_kana_cont_any）と同じく「含む」
    // 検索をするが、LIKE ではなく instr を使う。D1 の LIKE パターンは
    // 50 バイト上限があり、日本語タイトル（1 文字 3 バイト）では容易に
    // 超えてクエリ全体が失敗する。instr なら % / _ を含むタイトルも
    // ワイルドカードではなくリテラルとして扱える。
    let rows;
    try {
      rows = await db
        .select({
          annictWorkId: annictWorks.annictWorkId,
          nodeId: annictWorks.nodeId,
          title: annictWorks.title,
          titleKana: annictWorks.titleKana,
          titleEn: annictWorks.titleEn,
          seasonName: annictWorks.seasonName,
          seasonYear: annictWorks.seasonYear,
          imageUrl: annictWorks.imageUrl,
          malAnimeId: annictWorks.malAnimeId,
        })
        .from(annictWorks)
        .where(
          or(
            ...queries.flatMap((t) =>
              LOCAL_SEARCH_COLUMNS.map((col) => sql`instr(${col}, ${t}) > 0`),
            ),
          ),
        )
        .orderBy(desc(annictWorks.watchersCount))
        .limit(LOCAL_SEARCH_MAX_ROWS);
    } catch (err) {
      console.warn(
        JSON.stringify({
          level: "warn",
          event: "danime_local_search_failed",
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return null;
    }

    return rows.map((row): DanimeAnnictWork => ({
      annictWorkId: row.annictWorkId,
      nodeId: row.nodeId,
      title: row.title,
      titleKana: row.titleKana,
      titleEn: row.titleEn,
      seasonName: row.seasonName,
      seasonYear: row.seasonYear,
      imageUrl: row.imageUrl,
      malAnimeId: row.malAnimeId,
    }));
  };
  return Object.assign(search, {
    maxBatchSize: LOCAL_SEARCH_MAX_TITLES_PER_QUERY,
  });
}
