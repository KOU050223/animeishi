import { withAnnictRetry } from "../retry";
import { AnnictApiError, annictGraphQL, requireAnnictNodes } from "./graphql";
import type { AnnictResult } from "./tada";

const WORK_EPISODES_QUERY = `
query WorkEpisodes($annictIds: [Int!], $after: String) {
  searchWorks(annictIds: $annictIds, first: 1) {
    nodes {
      annictId
      episodes(first: 50, after: $after, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          annictId
          number
          numberText
          sortNumber
          title
          viewerDidTrack
          viewerRecordsCount
        }
      }
    }
  }
}`;

type WorkEpisodesResponse = AnnictResult<typeof WORK_EPISODES_QUERY>;

export type AnnictWorkEpisode = {
  annictEpisodeId: number;
  nodeId: string;
  number: number | null;
  numberText: string | null;
  sortNumber: number;
  title: string | null;
  viewerDidTrack: boolean;
  viewerRecordsCount: number;
};

const MAX_EPISODE_PAGES = 30;

export async function fetchAnnictWorkEpisodes(
  accessToken: string,
  annictWorkId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictWorkEpisode[] | null> {
  const episodes: AnnictWorkEpisode[] = [];
  const seenCursors = new Set<string>();
  let after: string | null = null;

  for (let page = 0; page < MAX_EPISODE_PAGES; page++) {
    const data = await withAnnictRetry(() =>
      annictGraphQL<WorkEpisodesResponse>(
        accessToken,
        WORK_EPISODES_QUERY,
        { annictIds: [annictWorkId], after },
        fetchImpl,
      ),
    );

    const work = data.searchWorks
      ? requireAnnictNodes(data.searchWorks.nodes, "searchWorks").find(
          (n) => n.annictId === annictWorkId,
        )
      : undefined;
    if (!work) return null;

    const episodeNodes =
      work.episodes == null
        ? []
        : requireAnnictNodes(work.episodes.nodes, "Work.episodes");
    for (const node of episodeNodes) {
      episodes.push({
        annictEpisodeId: node.annictId,
        nodeId: node.id,
        number: node.number,
        numberText: node.numberText,
        sortNumber: node.sortNumber,
        title: node.title,
        viewerDidTrack: node.viewerDidTrack,
        viewerRecordsCount: node.viewerRecordsCount,
      });
    }

    const { hasNextPage, endCursor } = work.episodes?.pageInfo ?? {
      hasNextPage: false,
      endCursor: null,
    };
    if (!hasNextPage) return episodes;
    if (
      !endCursor ||
      seenCursors.has(endCursor) ||
      page === MAX_EPISODE_PAGES - 1
    ) {
      throw new AnnictApiError(
        "Annict work episodes pagination did not complete",
        502,
        { annictWorkId, endCursor },
      );
    }
    seenCursors.add(endCursor);
    after = endCursor;
  }

  return episodes;
}

/** searchWorks(annictIds:) の 1 リクエストで返る作品数の上限（クエリの first と同じ値）。 */
export const ANNICT_SEARCH_WORKS_MAX_IDS = 50;

async function inChunks<T>(
  ids: number[],
  fetchChunk: (chunk: number[]) => Promise<T[]>,
): Promise<T[]> {
  const results: T[] = [];
  for (let i = 0; i < ids.length; i += ANNICT_SEARCH_WORKS_MAX_IDS) {
    results.push(
      ...(await fetchChunk(ids.slice(i, i + ANNICT_SEARCH_WORKS_MAX_IDS))),
    );
  }
  return results;
}

const WORKS_EPISODE_IDS_QUERY = `
query WorksEpisodeIds($annictIds: [Int!]) {
  searchWorks(annictIds: $annictIds, first: 50) {
    nodes {
      annictId
      episodes(first: 100, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        pageInfo { hasNextPage }
        nodes { annictId }
      }
    }
  }
}`;

type WorksEpisodeIdsResponse = AnnictResult<typeof WORKS_EPISODE_IDS_QUERY>;

export type AnnictWorkEpisodeIds = {
  annictWorkId: number;
  episodeIds: number[];
  hasMoreEpisodes: boolean;
};

const WORKS_EPISODES_QUERY = `
query WorksEpisodes($annictIds: [Int!]) {
  searchWorks(annictIds: $annictIds, first: 50) {
    nodes {
      annictId
      episodes(first: 50, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        pageInfo { hasNextPage }
        nodes {
          id
          annictId
          number
          numberText
          sortNumber
          title
          viewerDidTrack
          viewerRecordsCount
        }
      }
    }
  }
}`;

type WorksEpisodesResponse = AnnictResult<typeof WORKS_EPISODES_QUERY>;

export type AnnictWorkEpisodesBatch = {
  annictWorkId: number;
  episodes: AnnictWorkEpisode[];
  hasMoreEpisodes: boolean;
};

export async function fetchAnnictWorksEpisodesBatch(
  accessToken: string,
  annictWorkIds: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictWorkEpisodesBatch[]> {
  return inChunks(annictWorkIds, (chunk) =>
    fetchWorksEpisodesChunk(accessToken, chunk, fetchImpl),
  );
}

async function fetchWorksEpisodesChunk(
  accessToken: string,
  annictWorkIds: number[],
  fetchImpl: typeof fetch,
): Promise<AnnictWorkEpisodesBatch[]> {
  const data = await withAnnictRetry(() =>
    annictGraphQL<WorksEpisodesResponse>(
      accessToken,
      WORKS_EPISODES_QUERY,
      { annictIds: annictWorkIds },
      fetchImpl,
    ),
  );
  return (data.searchWorks?.nodes ?? []).map((work) => {
    if (!work) {
      throw new AnnictApiError("Annict works episodes returned null work", 502);
    }
    return {
      annictWorkId: work.annictId,
      episodes: (work.episodes == null
        ? []
        : requireAnnictNodes(work.episodes.nodes, "Work.episodes")
      ).map((node) => ({
        annictEpisodeId: node.annictId,
        nodeId: node.id,
        number: node.number,
        numberText: node.numberText,
        sortNumber: node.sortNumber,
        title: node.title,
        viewerDidTrack: node.viewerDidTrack,
        viewerRecordsCount: node.viewerRecordsCount,
      })),
      hasMoreEpisodes: work.episodes?.pageInfo.hasNextPage ?? false,
    };
  });
}

export async function fetchAnnictWorksEpisodeIds(
  accessToken: string,
  annictWorkIds: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictWorkEpisodeIds[]> {
  return inChunks(annictWorkIds, (chunk) =>
    fetchWorksEpisodeIdsChunk(accessToken, chunk, fetchImpl),
  );
}

async function fetchWorksEpisodeIdsChunk(
  accessToken: string,
  annictWorkIds: number[],
  fetchImpl: typeof fetch,
): Promise<AnnictWorkEpisodeIds[]> {
  const data = await withAnnictRetry(() =>
    annictGraphQL<WorksEpisodeIdsResponse>(
      accessToken,
      WORKS_EPISODE_IDS_QUERY,
      { annictIds: annictWorkIds },
      fetchImpl,
    ),
  );
  return (data.searchWorks?.nodes ?? []).map((work) => {
    if (!work) {
      throw new AnnictApiError(
        "Annict works episodeIds returned null work",
        502,
      );
    }
    return {
      annictWorkId: work.annictId,
      episodeIds: (work.episodes == null
        ? []
        : requireAnnictNodes(work.episodes.nodes, "Work.episodes")
      ).map((e) => e.annictId),
      hasMoreEpisodes: work.episodes?.pageInfo.hasNextPage ?? false,
    };
  });
}

const SEARCH_EPISODE_BY_ANNICT_ID_QUERY = `
query SearchEpisodeByAnnictId($annictIds: [Int!]) {
  searchEpisodes(annictIds: $annictIds, first: 1) {
    nodes {
      id
      annictId
      viewerDidTrack
      viewerRecordsCount
      work { annictId }
    }
  }
}`;

type SearchEpisodesResponse = AnnictResult<
  typeof SEARCH_EPISODE_BY_ANNICT_ID_QUERY
>;

export type AnnictEpisodeInfo = {
  annictEpisodeId: number;
  nodeId: string;
  annictWorkId: number;
  viewerDidTrack: boolean;
  viewerRecordsCount: number;
};

export async function fetchAnnictEpisodeByAnnictId(
  accessToken: string,
  annictEpisodeId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictEpisodeInfo | null> {
  const data = await withAnnictRetry(() =>
    annictGraphQL<SearchEpisodesResponse>(
      accessToken,
      SEARCH_EPISODE_BY_ANNICT_ID_QUERY,
      { annictIds: [annictEpisodeId] },
      fetchImpl,
    ),
  );

  const episode = data.searchEpisodes
    ? requireAnnictNodes(data.searchEpisodes.nodes, "searchEpisodes").find(
        (n) => n.annictId === annictEpisodeId,
      )
    : undefined;
  if (!episode?.work) return null;

  return {
    annictEpisodeId: episode.annictId,
    nodeId: episode.id,
    annictWorkId: episode.work.annictId,
    viewerDidTrack: episode.viewerDidTrack,
    viewerRecordsCount: episode.viewerRecordsCount,
  };
}
