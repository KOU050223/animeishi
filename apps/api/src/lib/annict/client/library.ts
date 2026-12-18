import { withAnnictRetry } from "../retry";
import type { AnnictRetryOptions } from "../retry";
import { isPersistableState } from "../statusState";
import type { AnnictStatusState } from "../statusState";

// NO_STATE は「視聴状態なし」と同じ扱いにする（呼び出し側は null だけを見る）。
function persistableStateOrNull(
  state: string | null | undefined,
): AnnictStatusState | null {
  return isPersistableState(state) ? state : null;
}
import {
  AnnictApiError,
  AnnictBudgetExhaustedError,
  annictGraphQL,
  requireAnnictNodes,
} from "./graphql";
import { expandSeasonQuery } from "./seasons";
import type { AnnictResult } from "./tada";
import {
  normalizeAnnictSeasonName,
  parseMalAnimeId,
  resolveWorkImageUrl,
} from "./workNodes";
import type { AnnictLibraryEntry } from "./workNodes";

const LIBRARY_ENTRIES_QUERY = `
query MyLibrary($after: String) {
  viewer {
    libraryEntries(first: 50, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        status { state }
        work {
          id
          annictId
          malAnimeId
          title
          titleKana
          titleEn
          seasonName
          seasonYear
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
    }
  }
}`;

type LibraryEntriesResponse = AnnictResult<typeof LIBRARY_ENTRIES_QUERY>;

const MAX_LIBRARY_PAGES = 40;

/**
 * 全ページを辿れたかどうか（coverage）とは別に、ページングそのものが終わらなかった。
 * 部分結果では「Annict に無い作品を消す」同期ができないため、結果を返さずに投げる。
 */
class AnnictLibraryPaginationError extends AnnictApiError {
  constructor(detail?: { maxPages: number; endCursor: string }) {
    super("Annict libraryEntries pagination did not complete", 502, detail);
    this.name = "AnnictLibraryPaginationError";
  }
}

/**
 * - full: ライブラリの全作品を取得できた
 * - partial: ページは辿り切ったが、Annict が一部のノードを null で返した
 */
export type AnnictLibraryCoverage = "full" | "partial";

export async function fetchAnnictLibraryEntries(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ entries: AnnictLibraryEntry[]; coverage: AnnictLibraryCoverage }> {
  const entries: AnnictLibraryEntry[] = [];
  let coverage: AnnictLibraryCoverage = "full";
  let after: string | null = null;
  const seenCursors = new Set<string>();

  for (let page = 0; page < MAX_LIBRARY_PAGES; page++) {
    const data: LibraryEntriesResponse =
      await annictGraphQL<LibraryEntriesResponse>(
        accessToken,
        LIBRARY_ENTRIES_QUERY,
        { after },
        fetchImpl,
      );

    const connection = data.viewer?.libraryEntries;
    if (!connection) {
      throw new AnnictApiError("Annict libraryEntries missing", 502);
    }

    if (connection.nodes == null) coverage = "partial";
    for (const node of connection.nodes ?? []) {
      const work = node?.work;
      if (!work) {
        coverage = "partial";
        continue;
      }
      entries.push({
        annictWorkId: work.annictId,
        nodeId: work.id,
        state: persistableStateOrNull(node?.status?.state),
        title: work.title,
        titleKana: work.titleKana,
        titleEn: work.titleEn,
        seasonName: normalizeAnnictSeasonName(work.seasonName, work.seasonYear),
        seasonYear: work.seasonYear,
        imageUrl: resolveWorkImageUrl(work.image),
        malAnimeId: parseMalAnimeId(work.malAnimeId),
        watchersCount: work.watchersCount,
      });
    }

    const { hasNextPage, endCursor } = connection.pageInfo;
    if (!hasNextPage) break;
    if (!endCursor) throw new AnnictLibraryPaginationError();
    if (page === MAX_LIBRARY_PAGES - 1 || seenCursors.has(endCursor)) {
      throw new AnnictLibraryPaginationError({
        maxPages: MAX_LIBRARY_PAGES,
        endCursor,
      });
    }
    seenCursors.add(endCursor);
    after = endCursor;
  }

  return { entries, coverage };
}

const UPDATE_STATUS_MUTATION = `
mutation UpdateStatus($workId: ID!, $state: StatusState!) {
  updateStatus(input: { workId: $workId, state: $state }) {
    clientMutationId
  }
}`;

type UpdateStatusResponse = AnnictResult<typeof UPDATE_STATUS_MUTATION>;

export async function updateAnnictStatus(
  accessToken: string,
  nodeId: string,
  state: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await annictGraphQL<UpdateStatusResponse>(
    accessToken,
    UPDATE_STATUS_MUTATION,
    { workId: nodeId, state },
    fetchImpl,
  );
}

const WORKS_VIEWER_STATUS_QUERY = `
query WorksViewerStatus($annictIds: [Int!]) {
  searchWorks(annictIds: $annictIds, first: 50) {
    nodes {
      annictId
      viewerStatusState
    }
  }
}`;

type WorksViewerStatusResponse = AnnictResult<typeof WORKS_VIEWER_STATUS_QUERY>;

const VIEWER_STATUS_CHUNK = 50;

export async function fetchAnnictViewerStatusStates(
  accessToken: string,
  annictWorkIds: number[],
  fetchImpl: typeof fetch = fetch,
  retryOptions?: AnnictRetryOptions,
): Promise<Map<number, AnnictStatusState>> {
  const states = new Map<number, AnnictStatusState>();
  for (let i = 0; i < annictWorkIds.length; i += VIEWER_STATUS_CHUNK) {
    const data = await withAnnictRetry(
      () =>
        annictGraphQL<WorksViewerStatusResponse>(
          accessToken,
          WORKS_VIEWER_STATUS_QUERY,
          { annictIds: annictWorkIds.slice(i, i + VIEWER_STATUS_CHUNK) },
          fetchImpl,
        ),
      retryOptions,
    );
    const nodes = requireAnnictNodes(data.searchWorks?.nodes, "searchWorks");
    for (const node of nodes) {
      if (isPersistableState(node.viewerStatusState)) {
        states.set(node.annictId, node.viewerStatusState);
      }
    }
  }
  return states;
}

const SEASON_WATCHING_PROGRESS_QUERY = `
query SeasonWatchingProgress($seasons: [String!], $after: String) {
  viewer {
    libraryEntries(seasons: $seasons, states: [WATCHING], first: 50, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        work {
          annictId
          episodesCount
          noEpisodes
          episodes(first: 100, orderBy: { field: SORT_NUMBER, direction: ASC }) {
            pageInfo { hasNextPage endCursor }
            nodes {
              viewerDidTrack
            }
          }
        }
      }
    }
  }
}`;

type SeasonWatchingProgressResponse = AnnictResult<
  typeof SEASON_WATCHING_PROGRESS_QUERY
>;

const WORK_EPISODES_PROGRESS_QUERY = `
query WorkEpisodesProgress($annictIds: [Int!], $after: String) {
  searchWorks(annictIds: $annictIds, first: 1) {
    nodes {
      annictId
      episodes(first: 100, after: $after, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          viewerDidTrack
        }
      }
    }
  }
}`;

type WorkEpisodesProgressResponse = AnnictResult<
  typeof WORK_EPISODES_PROGRESS_QUERY
>;

export type AnnictSeasonWatchingProgressItem = {
  annictWorkId: number;
  watchedEpisodesCount: number;
  episodesCount: number;
};

const MAX_PROGRESS_PAGES = 10;
// Workers Free の外部サブリクエスト上限（50 件）から、認証・観測用に 10 件残した予算。
const SEASON_WATCHING_PROGRESS_SUBREQUEST_BUDGET = 40;

function countTrackedEpisodes(
  nodes: readonly ({ viewerDidTrack: boolean } | null)[] | null | undefined,
): number {
  let count = 0;
  for (const ep of nodes ?? []) {
    if (ep?.viewerDidTrack) count += 1;
  }
  return count;
}

export async function fetchAnnictSeasonWatchingProgress(
  accessToken: string,
  season: string,
  fetchImpl: typeof fetch = fetch,
  options: {
    subrequestBudget?: number;
    retryOptions?: AnnictRetryOptions;
  } = {},
): Promise<AnnictSeasonWatchingProgressItem[]> {
  const items: AnnictSeasonWatchingProgressItem[] = [];
  type PendingWork = {
    item: AnnictSeasonWatchingProgressItem;
    trackedCount: number;
    after: string;
    seenCursors: Set<string>;
  };
  const pendingWorks: PendingWork[] = [];
  let after: string | null = null;
  const seenCursors = new Set<string>();
  const seasons = expandSeasonQuery(season);
  const subrequestBudget =
    options.subrequestBudget ?? SEASON_WATCHING_PROGRESS_SUBREQUEST_BUDGET;
  let remainingSubrequests = subrequestBudget;

  // libraryEntries のページング自体は常に完走させ、消費した回数だけ追加取得の予算から差し引く。
  const countingFetch: typeof fetch = (input, init) => {
    remainingSubrequests -= 1;
    return fetchImpl(input, init);
  };
  const budgetedFetch: typeof fetch = (input, init) => {
    if (remainingSubrequests <= 0) {
      return Promise.reject(new AnnictBudgetExhaustedError("own_budget"));
    }
    remainingSubrequests -= 1;
    return fetchImpl(input, init);
  };

  for (let page = 0; page < MAX_PROGRESS_PAGES; page++) {
    const data: SeasonWatchingProgressResponse = await withAnnictRetry(
      () =>
        annictGraphQL<SeasonWatchingProgressResponse>(
          accessToken,
          SEASON_WATCHING_PROGRESS_QUERY,
          { seasons, after },
          countingFetch,
        ),
      options.retryOptions,
    );

    const connection = data.viewer?.libraryEntries;
    if (!connection) {
      throw new AnnictApiError("Annict libraryEntries missing", 502);
    }

    for (const node of connection.nodes ?? []) {
      const work = node?.work;
      if (!work) continue;
      if (work.noEpisodes || work.episodesCount <= 0) {
        items.push({
          annictWorkId: work.annictId,
          watchedEpisodesCount: 0,
          episodesCount: 0,
        });
        continue;
      }
      const trackedCount = countTrackedEpisodes(work.episodes?.nodes);
      const item: AnnictSeasonWatchingProgressItem = {
        annictWorkId: work.annictId,
        watchedEpisodesCount: Math.min(trackedCount, work.episodesCount),
        episodesCount: work.episodesCount,
      };
      items.push(item);

      const episodePageInfo = work.episodes?.pageInfo;
      if (
        episodePageInfo?.hasNextPage &&
        episodePageInfo.endCursor &&
        trackedCount < work.episodesCount
      ) {
        pendingWorks.push({
          item,
          trackedCount,
          after: episodePageInfo.endCursor,
          seenCursors: new Set([episodePageInfo.endCursor]),
        });
      }
    }

    const { hasNextPage, endCursor } = connection.pageInfo;
    if (!hasNextPage) break;
    if (!endCursor || seenCursors.has(endCursor)) break;
    seenCursors.add(endCursor);
    after = endCursor;
  }

  // 1 つの超長期作品に予算を吸われて他作品が 100 話止まりにならないよう、作品ごとに 1 ページずつ進める。
  while (pendingWorks.length > 0 && remainingSubrequests > 0) {
    const pending = pendingWorks.shift()!;
    let data: WorkEpisodesProgressResponse;
    try {
      data = await withAnnictRetry(
        () =>
          annictGraphQL<WorkEpisodesProgressResponse>(
            accessToken,
            WORK_EPISODES_PROGRESS_QUERY,
            { annictIds: [pending.item.annictWorkId], after: pending.after },
            budgetedFetch,
          ),
        options.retryOptions,
      );
    } catch (err) {
      if (err instanceof AnnictBudgetExhaustedError) {
        pendingWorks.unshift(pending);
        break;
      }
      throw err;
    }

    const work = data.searchWorks?.nodes?.find(
      (n) => n?.annictId === pending.item.annictWorkId,
    );
    if (!work?.episodes) continue;

    pending.trackedCount += countTrackedEpisodes(work.episodes.nodes);
    pending.item.watchedEpisodesCount = Math.min(
      pending.trackedCount,
      pending.item.episodesCount,
    );

    const episodePageInfo = work.episodes.pageInfo;
    if (
      !episodePageInfo?.hasNextPage ||
      !episodePageInfo.endCursor ||
      pending.seenCursors.has(episodePageInfo.endCursor) ||
      pending.trackedCount >= pending.item.episodesCount
    ) {
      continue;
    }
    pending.seenCursors.add(episodePageInfo.endCursor);
    pending.after = episodePageInfo.endCursor;
    pendingWorks.push(pending);
  }

  if (pendingWorks.length > 0) {
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "season_watching_progress_budget_exhausted",
        season,
        budget: subrequestBudget,
        remainingWorks: pendingWorks.length,
      }),
    );
  }

  return items;
}
