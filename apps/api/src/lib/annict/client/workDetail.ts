import { withAnnictRetry } from "../retry";
import { isPersistableState } from "../statusState";
import { annictGraphQL, requireAnnictNodes } from "./graphql";
import type { AnnictResult } from "./tada";
import {
  normalizeAnnictSeasonName,
  parseMalAnimeId,
  resolveWorkImageUrl,
} from "./workNodes";
import type { AnnictLibraryEntry } from "./workNodes";

const WORK_DETAIL_QUERY = `
query WorkDetail($annictIds: [Int!]) {
  searchWorks(annictIds: $annictIds, first: 1) {
    nodes {
      id
      annictId
      malAnimeId
      title
      titleKana
      titleEn
      titleRo
      seasonName
      seasonYear
      media
      episodesCount
      noEpisodes
      watchersCount
      reviewsCount
      satisfactionRate
      officialSiteUrl
      officialSiteUrlEn
      wikipediaUrl
      wikipediaUrlEn
      twitterUsername
      twitterHashtag
      viewerStatusState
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
      staffRoleOthers: staffs(first: 50, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        nodes { annictId roleOther }
      }
      casts(first: 50, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        nodes {
          annictId
          sortNumber
          person { annictId name }
          character { annictId name }
        }
      }
    }
  }
}`;

function workDetailQuery(includeViewerStatus: boolean): string {
  return includeViewerStatus
    ? WORK_DETAIL_QUERY
    : WORK_DETAIL_QUERY.replace("viewerStatusState", "");
}

type WorkDetailResponse = AnnictResult<typeof WORK_DETAIL_QUERY>;
type WorkDetailNodeFull = NonNullable<
  NonNullable<NonNullable<WorkDetailResponse["searchWorks"]>["nodes"]>[number]
>;
type WorkDetailNode = Omit<WorkDetailNodeFull, "viewerStatusState"> & {
  viewerStatusState?: WorkDetailNodeFull["viewerStatusState"];
};

type AnnictWorkStaff = {
  annictStaffId: number;
  name: string;
  role: string;
  resource: {
    kind: "person" | "organization";
    annictId: number;
  };
};

type AnnictWorkCast = {
  annictCastId: number;
  annictPersonId: number;
  personName: string;
  characterName: string | null;
  sortNumber: number;
};

export type AnnictWorkDetail = AnnictLibraryEntry & {
  titleRo: string | null;
  media: string;
  episodesCount: number;
  noEpisodes: boolean;
  watchersCount: number;
  reviewsCount: number;
  satisfactionRate: number | null;
  officialSiteUrl: string | null;
  officialSiteUrlEn: string | null;
  wikipediaUrl: string | null;
  wikipediaUrlEn: string | null;
  twitterUsername: string | null;
  twitterHashtag: string | null;
  staffs: AnnictWorkStaff[];
  casts: AnnictWorkCast[];
};

// Annict のスキーマでは Staff.roleOther は non-null だが、古いデータでは
// role が other 以外のスタッフで null が返り、そのスタッフ行ごと null になって
// errors も返る（ANIMEISHI-API-C）。一覧の staffs では roleOther を取らず、
// 別名の staffRoleOthers で取ってこのエラーだけを許容し、取れた行だけ使う。
const STAFF_ROLE_OTHER_NULL_ERROR =
  "Cannot return null for non-nullable field Staff.roleOther";

function isStaffRoleOtherNullError(error: { message: string }): boolean {
  return error.message === STAFF_ROLE_OTHER_NULL_ERROR;
}

export async function fetchAnnictWorkDetail(
  accessToken: string,
  annictWorkId: number,
  fetchImpl: typeof fetch = fetch,
  options: { includeViewerStatus?: boolean } = {},
): Promise<AnnictWorkDetail | null> {
  const includeViewerStatus = options.includeViewerStatus ?? true;
  const data = await withAnnictRetry(() =>
    annictGraphQL<WorkDetailResponse>(
      accessToken,
      workDetailQuery(includeViewerStatus),
      { annictIds: [annictWorkId] },
      fetchImpl,
      isStaffRoleOtherNullError,
    ),
  );

  const work: WorkDetailNode | null | undefined = data.searchWorks
    ? requireAnnictNodes(data.searchWorks.nodes, "searchWorks").find(
        (n) => n.annictId === annictWorkId,
      )
    : undefined;
  if (!work) return null;

  const roleOtherByStaffId = new Map<number, string>();
  for (const node of work.staffRoleOthers?.nodes ?? []) {
    if (node?.roleOther) roleOtherByStaffId.set(node.annictId, node.roleOther);
  }

  return {
    annictWorkId: work.annictId,
    nodeId: work.id,
    state:
      includeViewerStatus && isPersistableState(work.viewerStatusState)
        ? work.viewerStatusState
        : null,
    title: work.title,
    titleKana: work.titleKana,
    titleEn: work.titleEn,
    seasonName: normalizeAnnictSeasonName(work.seasonName, work.seasonYear),
    seasonYear: work.seasonYear,
    imageUrl: resolveWorkImageUrl(work.image),
    malAnimeId: parseMalAnimeId(work.malAnimeId),
    titleRo: work.titleRo,
    media: work.media,
    episodesCount: work.episodesCount,
    noEpisodes: work.noEpisodes,
    watchersCount: work.watchersCount,
    reviewsCount: work.reviewsCount,
    satisfactionRate: work.satisfactionRate,
    officialSiteUrl: work.officialSiteUrl,
    officialSiteUrlEn: work.officialSiteUrlEn,
    wikipediaUrl: work.wikipediaUrl,
    wikipediaUrlEn: work.wikipediaUrlEn,
    twitterUsername: work.twitterUsername,
    twitterHashtag: work.twitterHashtag,
    staffs: (work.staffs?.nodes ?? []).flatMap((node) => {
      const resource = node?.resource;
      if (!resource) return [];
      return [
        {
          annictStaffId: node.annictId,
          name: node.name,
          role: roleOtherByStaffId.get(node.annictId) || node.roleText,
          resource: {
            kind:
              resource.__typename === "Organization"
                ? ("organization" as const)
                : ("person" as const),
            annictId: resource.annictId,
          },
        },
      ];
    }),
    casts: (work.casts?.nodes ?? []).flatMap((node) => {
      if (!node?.person) return [];
      return [
        {
          annictCastId: node.annictId,
          annictPersonId: node.person.annictId,
          personName: node.person.name,
          characterName: node.character?.name ?? null,
          sortNumber: node.sortNumber,
        },
      ];
    }),
  };
}
