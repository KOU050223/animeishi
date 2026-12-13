import { annictGraphQL, requireAnnictNodes } from "./graphql";
import type { AnnictResult } from "./tada";
import {
  normalizeAnnictSeasonName,
  parseMalAnimeId,
  resolveWorkImageUrl,
} from "./workNodes";
import type { AnnictCatalogEntry } from "./workNodes";

const WORK_CREDITS_QUERY = `
query WorkCredits($seasons: [String!], $after: String, $first: Int!) {
  searchWorks(
    seasons: $seasons
    after: $after
    first: $first
    orderBy: { field: CREATED_AT, direction: ASC }
  ) {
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
      staffs(first: 50, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        nodes {
          annictId
          name
          roleText
          sortNumber
          resource {
            __typename
            ... on Person { annictId }
            ... on Organization { annictId }
          }
        }
      }
      casts(first: 50, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        nodes {
          annictId
          sortNumber
          person { annictId name }
          character { name }
        }
      }
    }
  }
}`;

type WorkCreditsResponse = AnnictResult<typeof WORK_CREDITS_QUERY>;

export type AnnictStaffCredit = {
  annictStaffId: number;
  resourceKind: "person" | "organization";
  resourceAnnictId: number;
  name: string;
  roleText: string;
  sortNumber: number;
};

export type AnnictCastCredit = {
  annictCastId: number;
  personAnnictId: number;
  personName: string;
  characterName: string | null;
  sortNumber: number;
};

export type AnnictWorkCredits = {
  work: AnnictCatalogEntry;
  staffs: AnnictStaffCredit[];
  casts: AnnictCastCredit[];
};

export type AnnictWorkCreditsPage = {
  works: AnnictWorkCredits[];
  endCursor: string | null;
  hasNextPage: boolean;
};

/**
 * 作品とスタッフ・キャストを 1 ページ分取る。Annict の GraphQL は量に関係なく
 * 1 リクエスト 1 件と数えるので、作品をまとめて取る。スタッフ・キャストは
 * 並び順の先頭 50 件までで、長寿作品の端役は落ちる。
 * Cron から呼ぶので再試行しない（次の回に同じカーソルから取り直す）。
 */
export async function fetchAnnictWorkCreditsPage(
  accessToken: string,
  args: { seasons?: string[]; after: string | null; first: number },
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictWorkCreditsPage> {
  const data = await annictGraphQL<WorkCreditsResponse>(
    accessToken,
    WORK_CREDITS_QUERY,
    {
      ...(args.seasons ? { seasons: args.seasons } : {}),
      after: args.after,
      first: args.first,
    },
    fetchImpl,
  );
  const connection = data.searchWorks;
  if (!connection) return { works: [], endCursor: null, hasNextPage: false };
  const nodes = requireAnnictNodes(connection.nodes, "searchWorks");
  return {
    works: nodes.map((node) => ({
      work: {
        annictWorkId: node.annictId,
        nodeId: node.id,
        state: null,
        title: node.title,
        titleKana: node.titleKana,
        titleEn: node.titleEn,
        seasonName: normalizeAnnictSeasonName(node.seasonName, node.seasonYear),
        seasonYear: node.seasonYear,
        imageUrl: resolveWorkImageUrl(node.image),
        malAnimeId: parseMalAnimeId(node.malAnimeId),
        media: node.media,
        watchersCount: node.watchersCount,
      },
      staffs: (node.staffs?.nodes ?? []).flatMap((staff) => {
        const resource = staff?.resource;
        if (!staff || !resource) return [];
        return [
          {
            annictStaffId: staff.annictId,
            resourceKind:
              resource.__typename === "Organization"
                ? ("organization" as const)
                : ("person" as const),
            resourceAnnictId: resource.annictId,
            name: staff.name,
            roleText: staff.roleText,
            sortNumber: staff.sortNumber,
          },
        ];
      }),
      casts: (node.casts?.nodes ?? []).flatMap((cast) => {
        if (!cast?.person) return [];
        return [
          {
            annictCastId: cast.annictId,
            personAnnictId: cast.person.annictId,
            personName: cast.person.name,
            characterName: cast.character?.name ?? null,
            sortNumber: cast.sortNumber,
          },
        ];
      }),
    })),
    endCursor: connection.pageInfo.endCursor ?? null,
    hasNextPage: connection.pageInfo.hasNextPage,
  };
}
