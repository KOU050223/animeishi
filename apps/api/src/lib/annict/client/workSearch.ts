import {
  asciiToFullwidth,
  hiraganaToKatakana,
  katakanaToHiragana,
} from "@animeishi/shared";
import { withAnnictRetry } from "../retry";
import { AnnictApiError, annictGraphQL, requireAnnictNodes } from "./graphql";
import { expandSeasonQuery } from "./seasons";
import type { AnnictResult } from "./tada";
import {
  normalizeAnnictSeasonName,
  parseMalAnimeId,
  resolveWorkImageUrl,
} from "./workNodes";
import type { AnnictCatalogEntry } from "./workNodes";

const SEARCH_WORK_BY_ANNICT_ID_QUERY = `
query SearchWorkNodeId($annictIds: [Int!]) {
  searchWorks(annictIds: $annictIds, first: 1) {
    nodes {
      id
      annictId
      malAnimeId
      title
      titleKana
      titleEn
      seasonName
      seasonYear
      media
      watchersCount
      image { 
internalUrl(size: "300")
recommendedImageUrl
facebookOgImageUrl
twitterBiggerAvatarUrl
twitterAvatarUrl
twitterNormalAvatarUrl
twitterMiniAvatarUrl
 }
    }
  }
}`;

type SearchWorksResponse = AnnictResult<typeof SEARCH_WORK_BY_ANNICT_ID_QUERY>;

export async function fetchAnnictWorkByAnnictId(
  accessToken: string,
  annictWorkId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictCatalogEntry | null> {
  const data = await annictGraphQL<SearchWorksResponse>(
    accessToken,
    SEARCH_WORK_BY_ANNICT_ID_QUERY,
    { annictIds: [annictWorkId] },
    fetchImpl,
  );

  const work = data.searchWorks
    ? requireAnnictNodes(data.searchWorks.nodes, "searchWorks").find(
        (n) => n.annictId === annictWorkId,
      )
    : undefined;
  if (!work) return null;

  return {
    annictWorkId: work.annictId,
    nodeId: work.id,
    state: null,
    title: work.title,
    titleKana: work.titleKana,
    titleEn: work.titleEn,
    seasonName: normalizeAnnictSeasonName(work.seasonName, work.seasonYear),
    seasonYear: work.seasonYear,
    imageUrl: resolveWorkImageUrl(work.image),
    malAnimeId: parseMalAnimeId(work.malAnimeId),
    media: work.media,
    watchersCount: work.watchersCount,
  };
}

const SEARCH_WORKS_BY_TITLE_QUERY = `
query SearchWorksByTitle($titles: [String!], $after: String) {
  searchWorks(titles: $titles, orderBy: { field: WATCHERS_COUNT, direction: DESC }, first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      annictId
      malAnimeId
      title
      titleKana
      titleEn
      seasonName
      seasonYear
      media
      watchersCount
      image { 
internalUrl(size: "300")
recommendedImageUrl
facebookOgImageUrl
twitterBiggerAvatarUrl
twitterAvatarUrl
twitterNormalAvatarUrl
twitterMiniAvatarUrl
 }
    }
  }
}`;

const SEARCH_WORKS_BY_TITLE_RELEVANCE_QUERY = `
query SearchWorksByTitleRelevance($titles: [String!], $after: String) {
  searchWorks(titles: $titles, first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      annictId
      malAnimeId
      title
      titleKana
      titleEn
      seasonName
      seasonYear
      media
      watchersCount
      image { 
internalUrl(size: "300")
recommendedImageUrl
facebookOgImageUrl
twitterBiggerAvatarUrl
twitterAvatarUrl
twitterNormalAvatarUrl
twitterMiniAvatarUrl
 }
    }
  }
}`;

type SearchWorksByTitleResponse = AnnictResult<
  typeof SEARCH_WORKS_BY_TITLE_QUERY
>;
type SearchWorksByTitleRelevanceResponse = AnnictResult<
  typeof SEARCH_WORKS_BY_TITLE_RELEVANCE_QUERY
>;

function mapSearchWorksConnection(
  connection: SearchWorksByTitleResponse["searchWorks"] | null,
): {
  works: AnnictCatalogEntry[];
  hasNextPage: boolean;
  endCursor: string | null;
} {
  if (!connection) {
    return { works: [], hasNextPage: false, endCursor: null };
  }

  const works: AnnictCatalogEntry[] = requireAnnictNodes(
    connection.nodes,
    "searchWorks",
  ).map((work) => ({
    annictWorkId: work.annictId,
    nodeId: work.id,
    state: null,
    title: work.title,
    titleKana: work.titleKana,
    titleEn: work.titleEn,
    seasonName: normalizeAnnictSeasonName(work.seasonName, work.seasonYear),
    seasonYear: work.seasonYear,
    imageUrl: resolveWorkImageUrl(work.image),
    malAnimeId: parseMalAnimeId(work.malAnimeId),
    media: work.media,
    watchersCount: work.watchersCount,
  }));

  return {
    works,
    hasNextPage: connection.pageInfo.hasNextPage,
    endCursor: connection.pageInfo.endCursor,
  };
}

/**
 * 検索語の表記揺れを並べる。Annict は title と title_kana（ひらがなの読み）に
 * ILIKE で部分一致させるので大小文字は向こうで吸収されるが、カタカナ・全角英数字・
 * 半角カナ・半角記号（「けいおん!」で「けいおん！」）は当たらない。title_kana が
 * 空の作品もあるので、ひらがな入力にはカタカナ版も並べる。titles はいずれかに
 * 一致すれば返す（cont_any）ので、揺れを並べても問い合わせは 1 回のまま。
 */
export function titleSearchVariants(title: string): string[] {
  const nfkc = title.normalize("NFKC");
  return [
    ...new Set([
      title,
      nfkc,
      katakanaToHiragana(nfkc),
      hiraganaToKatakana(nfkc),
      asciiToFullwidth(nfkc),
    ]),
  ];
}

export async function searchAnnictWorksByTitle(
  accessToken: string,
  title: string,
  after: string | null = null,
  fetchImpl: typeof fetch = fetch,
  options: { orderByWatchersCount?: boolean } = {},
): Promise<{
  works: AnnictCatalogEntry[];
  hasNextPage: boolean;
  endCursor: string | null;
}> {
  const data = options.orderByWatchersCount
    ? await annictGraphQL<SearchWorksByTitleResponse>(
        accessToken,
        SEARCH_WORKS_BY_TITLE_QUERY,
        { titles: titleSearchVariants(title), after },
        fetchImpl,
      )
    : await annictGraphQL<SearchWorksByTitleRelevanceResponse>(
        accessToken,
        SEARCH_WORKS_BY_TITLE_RELEVANCE_QUERY,
        { titles: titleSearchVariants(title), after },
        fetchImpl,
      );

  return mapSearchWorksConnection(data.searchWorks);
}

// Annict の titles は ransack の title_or_title_kana_cont_any → Postgres の
// ILIKE 部分一致になる。制御文字（NUL 等）は DB 側が invalid byte sequence で
// 弾き、HTTP 200 の GraphQL errors として返るため、送る前に取り除く
// （issue #219: 1 件混入でチャンク全体が 502 になった）。
const SEARCH_TITLE_CONTROL_CHARS = /\p{Cc}/gu;

function sanitizeSearchTitle(title: string): string {
  return title.replace(SEARCH_TITLE_CONTROL_CHARS, "").trim();
}

const LOG_TITLE_SAMPLE = 5;
const LOG_TITLE_MAX_LEN = 80;

function logTitleSearchFailed(
  scope: "union" | "single",
  titles: string[],
  err: AnnictApiError,
): void {
  console.warn(
    JSON.stringify({
      level: "warn",
      event: "danime_title_search_failed",
      scope,
      titleCount: titles.length,
      titleSample: titles
        .slice(0, LOG_TITLE_SAMPLE)
        .map((t) =>
          t.length > LOG_TITLE_MAX_LEN
            ? `${t.slice(0, LOG_TITLE_MAX_LEN)}…`
            : t,
        ),
      annictStatus: err.status,
      error: err.message,
    }),
  );
}

export function isAnnictGraphQLError(err: unknown): err is AnnictApiError {
  return (
    err instanceof AnnictApiError &&
    err.status === 200 &&
    Array.isArray(err.detail)
  );
}

/**
 * union クエリが GraphQL エラー（末尾の `\` 等 LIKE パターンとして解釈
 * できない入力）で落ちた場合はタイトルごとに検索し直し、失敗したタイトル
 * だけを結果から落とす（issue #219）。全タイトルが落ちた場合（検索語が
 * 1 件の場合を含む）は上流障害として元のエラーを投げる。
 */
export async function searchAnnictWorksByTitles(
  accessToken: string,
  titles: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictCatalogEntry[]> {
  const sanitized = [...new Set(titles.map(sanitizeSearchTitle))].filter(
    (t) => t.length > 0,
  );
  if (sanitized.length === 0) return [];

  const run = async (ts: string[]) => {
    const data = await annictGraphQL<SearchWorksByTitleRelevanceResponse>(
      accessToken,
      SEARCH_WORKS_BY_TITLE_RELEVANCE_QUERY,
      { titles: ts },
      fetchImpl,
    );
    return mapSearchWorksConnection(data.searchWorks).works;
  };

  try {
    return await run(sanitized);
  } catch (err) {
    if (!isAnnictGraphQLError(err)) throw err;
    logTitleSearchFailed("union", sanitized, err);
    if (sanitized.length === 1) throw err;

    const works: AnnictCatalogEntry[] = [];
    let failed = 0;
    for (const title of sanitized) {
      try {
        works.push(...(await run([title])));
      } catch (perTitle) {
        if (!isAnnictGraphQLError(perTitle)) throw perTitle;
        failed++;
        logTitleSearchFailed("single", [title], perTitle);
      }
    }
    if (failed === sanitized.length) throw err;
    return works;
  }
}

const SEARCH_WORKS_BY_ANNICT_IDS_QUERY = `
query SearchWorksByAnnictIds($annictIds: [Int!]) {
  searchWorks(annictIds: $annictIds, first: 50) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      annictId
      malAnimeId
      title
      titleKana
      titleEn
      seasonName
      seasonYear
      media
      watchersCount
      image { 
internalUrl(size: "300")
recommendedImageUrl
facebookOgImageUrl
twitterBiggerAvatarUrl
twitterAvatarUrl
twitterNormalAvatarUrl
twitterMiniAvatarUrl
 }
    }
  }
}`;

export async function searchAnnictWorksByIds(
  accessToken: string,
  annictWorkIds: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictCatalogEntry[]> {
  if (annictWorkIds.length === 0) return [];
  const data = await annictGraphQL<
    AnnictResult<typeof SEARCH_WORKS_BY_ANNICT_IDS_QUERY>
  >(
    accessToken,
    SEARCH_WORKS_BY_ANNICT_IDS_QUERY,
    { annictIds: annictWorkIds },
    fetchImpl,
  );

  return mapSearchWorksConnection(data.searchWorks).works;
}

const MAX_SEASON_PAGES = 12;

const SEARCH_WORKS_BY_SEASON_QUERY = `
query SearchWorksBySeason($seasons: [String!], $after: String) {
  searchWorks(seasons: $seasons, orderBy: { field: WATCHERS_COUNT, direction: DESC }, first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      annictId
      malAnimeId
      title
      titleKana
      titleEn
      seasonName
      seasonYear
      media
      watchersCount
      image { 
internalUrl(size: "300")
recommendedImageUrl
facebookOgImageUrl
twitterBiggerAvatarUrl
twitterAvatarUrl
twitterNormalAvatarUrl
twitterMiniAvatarUrl
 }
    }
  }
}`;

export async function searchAnnictWorksBySeason(
  accessToken: string,
  season: string,
  after: string | null = null,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  works: AnnictCatalogEntry[];
  hasNextPage: boolean;
  endCursor: string | null;
}> {
  const worksById = new Map<number, AnnictCatalogEntry>();
  const seenCursors = new Set<string>();
  let cursor = after;
  let lastEndCursor: string | null = null;

  for (let page = 0; page < MAX_SEASON_PAGES; page++) {
    const data = await withAnnictRetry(() =>
      annictGraphQL<AnnictResult<typeof SEARCH_WORKS_BY_SEASON_QUERY>>(
        accessToken,
        SEARCH_WORKS_BY_SEASON_QUERY,
        { seasons: expandSeasonQuery(season), after: cursor },
        fetchImpl,
      ),
    );

    const mapped = mapSearchWorksConnection(data.searchWorks);
    for (const w of mapped.works) worksById.set(w.annictWorkId, w);

    if (!mapped.hasNextPage) {
      return {
        works: [...worksById.values()],
        hasNextPage: false,
        endCursor: null,
      };
    }
    if (!mapped.endCursor || seenCursors.has(mapped.endCursor)) {
      throw new AnnictApiError(
        "Annict season works pagination did not complete",
        502,
        { season, endCursor: mapped.endCursor },
      );
    }
    seenCursors.add(mapped.endCursor);
    lastEndCursor = mapped.endCursor;
    cursor = mapped.endCursor;
  }

  return {
    works: [...worksById.values()],
    hasNextPage: true,
    endCursor: lastEndCursor,
  };
}
