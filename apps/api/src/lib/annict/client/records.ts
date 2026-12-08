import { withAnnictRetry } from "../retry";
import { AnnictApiError, annictGraphQL, requireAnnictNodes } from "./graphql";
import type { AnnictResult } from "./tada";

const VIEWER_RECORDS_QUERY = `
query ViewerRecords($after: String) {
  viewer {
    annictId
    records(first: 50, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        annictId
        createdAt
        episode { annictId }
        work { annictId }
      }
    }
  }
}`;

type ViewerRecordsResponse = AnnictResult<typeof VIEWER_RECORDS_QUERY>;

export type AnnictViewerRecord = {
  annictRecordId: number;
  recordNodeId: string;
  createdAt: string;
  annictEpisodeId: number;
  annictWorkId: number;
};

const DEFAULT_MAX_RECORD_PAGES = 10;

export async function fetchAnnictViewerRecords(
  accessToken: string,
  options: {
    filter: (record: AnnictViewerRecord) => boolean;
    expectedCount: number;
    maxPages?: number;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<{
  records: AnnictViewerRecord[];
  complete: boolean;
  viewerAnnictId: number | null;
}> {
  const { filter, expectedCount } = options;
  const maxPages = options.maxPages ?? DEFAULT_MAX_RECORD_PAGES;
  const records: AnnictViewerRecord[] = [];
  const seenCursors = new Set<string>();
  let after: string | null = null;
  let viewerAnnictId: number | null = null;
  let sawNullRecord = false;

  for (let page = 0; page < maxPages; page++) {
    const data = await withAnnictRetry(() =>
      annictGraphQL<ViewerRecordsResponse>(
        accessToken,
        VIEWER_RECORDS_QUERY,
        { after },
        fetchImpl,
      ),
    );
    viewerAnnictId = data.viewer?.annictId ?? null;

    const connection = data.viewer?.records;
    if (connection?.nodes == null) sawNullRecord = true;
    for (const node of connection?.nodes ?? []) {
      if (!node?.episode || !node.work) {
        sawNullRecord = true;
        continue;
      }
      const record: AnnictViewerRecord = {
        annictRecordId: node.annictId,
        recordNodeId: node.id,
        createdAt: node.createdAt,
        annictEpisodeId: node.episode.annictId,
        annictWorkId: node.work.annictId,
      };
      if (filter(record)) records.push(record);
    }
    if (records.length >= expectedCount) {
      return { records, complete: true, viewerAnnictId };
    }

    const { hasNextPage, endCursor } = connection?.pageInfo ?? {
      hasNextPage: false,
      endCursor: null,
    };
    if (!hasNextPage) {
      return { records, complete: !sawNullRecord, viewerAnnictId };
    }
    if (!endCursor || seenCursors.has(endCursor)) {
      return { records, complete: false, viewerAnnictId };
    }
    seenCursors.add(endCursor);
    after = endCursor;
  }

  return {
    records,
    complete: records.length >= expectedCount && !sawNullRecord,
    viewerAnnictId,
  };
}

// Annict には「viewer の特定作品へのレビュー」を直接引くフィールドがない
// （User.reviews は存在せず、Work.reviews は全ユーザーのレビュー）。
// 対象作品のレビューを新しい順に辿り、viewer.annictId と一致するものを探す。
const MAX_WORK_REVIEW_PAGES = 4;

const WORK_REVIEWS_QUERY = `
query ViewerWorkReview($annictIds: [Int!], $after: String) {
  viewer { annictId }
  searchWorks(annictIds: $annictIds, first: 1) {
    nodes {
      reviews(first: 50, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes { ratingOverallState user { annictId } }
      }
    }
  }
}`;

type WorkReviewsResponse = AnnictResult<typeof WORK_REVIEWS_QUERY>;

export async function fetchAnnictViewerWorkRating(
  accessToken: string,
  annictWorkId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  let after: string | null = null;
  const seenCursors = new Set<string>();
  for (let page = 0; page < MAX_WORK_REVIEW_PAGES; page++) {
    const data = await withAnnictRetry(() =>
      annictGraphQL<WorkReviewsResponse>(
        accessToken,
        WORK_REVIEWS_QUERY,
        { annictIds: [annictWorkId], after },
        fetchImpl,
      ),
    );
    const viewerId = data.viewer?.annictId;
    const connection = data.searchWorks?.nodes?.[0]?.reviews;
    if (viewerId != null) {
      const own = connection
        ? requireAnnictNodes(connection.nodes, "Work.reviews").find(
            (n) => n.user?.annictId === viewerId,
          )
        : undefined;
      if (own) return own.ratingOverallState;
    }
    const { hasNextPage, endCursor } = connection?.pageInfo ?? {
      hasNextPage: false,
      endCursor: null,
    };
    if (!hasNextPage || !endCursor || seenCursors.has(endCursor)) return null;
    seenCursors.add(endCursor);
    after = endCursor;
  }
  return null;
}

const CREATE_RECORD_MUTATION = `
mutation CreateRecord($episodeId: ID!) {
  createRecord(input: { episodeId: $episodeId }) {
    record {
      id
      annictId
      createdAt
    }
  }
}`;

type CreateRecordResponse = AnnictResult<typeof CREATE_RECORD_MUTATION>;

export async function createAnnictRecord(
  accessToken: string,
  episodeNodeId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  annictRecordId: number;
  recordNodeId: string;
  createdAt: string;
}> {
  const data = await annictGraphQL<CreateRecordResponse>(
    accessToken,
    CREATE_RECORD_MUTATION,
    { episodeId: episodeNodeId },
    fetchImpl,
  );
  const record = data.createRecord?.record;
  if (!record) {
    throw new AnnictApiError("Annict createRecord returned no record", 502);
  }
  return {
    annictRecordId: record.annictId,
    recordNodeId: record.id,
    createdAt: record.createdAt,
  };
}

const DELETE_RECORD_MUTATION = `
mutation DeleteRecord($recordId: ID!) {
  deleteRecord(input: { recordId: $recordId }) {
    clientMutationId
  }
}`;

type DeleteRecordResponse = AnnictResult<typeof DELETE_RECORD_MUTATION>;

export async function deleteAnnictRecord(
  accessToken: string,
  recordNodeId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const data = await annictGraphQL<DeleteRecordResponse>(
    accessToken,
    DELETE_RECORD_MUTATION,
    { recordId: recordNodeId },
    fetchImpl,
  );
  if (!data.deleteRecord) {
    throw new AnnictApiError("Annict deleteRecord returned no result", 502);
  }
}
