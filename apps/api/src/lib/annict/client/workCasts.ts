import { withAnnictRetry } from "../retry";
import { annictGraphQL, requireAnnictNodes } from "./graphql";
import type { AnnictResult } from "./tada";
import {
  normalizeAnnictSeasonName,
  parseMalAnimeId,
  resolveWorkImageUrl,
} from "./workNodes";
import type { AnnictLibraryEntry } from "./workNodes";

const WORK_CASTS_QUERY = `
query WorkCasts($annictIds: [Int!]) {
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
      image { 
internalUrl(size: "300")
recommendedImageUrl
facebookOgImageUrl
twitterBiggerAvatarUrl
twitterAvatarUrl
twitterNormalAvatarUrl
twitterMiniAvatarUrl
 }
      casts(first: 50, orderBy: { field: SORT_NUMBER, direction: ASC }) {
        nodes {
          sortNumber
          character {
            annictId
            name
            nameKana
            nameEn
          }
        }
      }
    }
  }
}`;

type WorkCastsResponse = AnnictResult<typeof WORK_CASTS_QUERY>;

export type AnnictCharacterSummary = {
  annictCharacterId: number;
  name: string;
  nameKana: string | null;
  nameEn: string | null;
  sortNumber: number;
};

export type AnnictWorkCasts = {
  work: AnnictLibraryEntry;
  characters: AnnictCharacterSummary[];
};

export async function fetchAnnictWorkCasts(
  accessToken: string,
  annictWorkId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<AnnictWorkCasts | null> {
  const data = await withAnnictRetry(() =>
    annictGraphQL<WorkCastsResponse>(
      accessToken,
      WORK_CASTS_QUERY,
      { annictIds: [annictWorkId] },
      fetchImpl,
    ),
  );

  const work = data.searchWorks
    ? requireAnnictNodes(data.searchWorks.nodes, "searchWorks").find(
        (n) => n.annictId === annictWorkId,
      )
    : undefined;
  if (!work) return null;

  const charactersById = new Map<number, AnnictCharacterSummary>();
  for (const cast of work.casts?.nodes ?? []) {
    const character = cast?.character;
    if (!character) continue;
    const existing = charactersById.get(character.annictId);
    if (!existing || cast.sortNumber < existing.sortNumber) {
      charactersById.set(character.annictId, {
        annictCharacterId: character.annictId,
        name: character.name,
        nameKana: character.nameKana,
        nameEn: character.nameEn,
        sortNumber: cast.sortNumber,
      });
    }
  }

  return {
    work: {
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
    },
    characters: [...charactersById.values()].toSorted(
      (a, b) => a.sortNumber - b.sortNumber,
    ),
  };
}
