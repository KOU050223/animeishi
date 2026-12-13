import type { AnnictResult } from "./tada";

const WORK_IMAGE_FRAGMENT = `fragment AnnictWorkImageFields on WorkImage {
  internalUrl(size: "300")
  recommendedImageUrl
  facebookOgImageUrl
  twitterBiggerAvatarUrl
  twitterAvatarUrl
  twitterNormalAvatarUrl
  twitterMiniAvatarUrl
}`;

export type AnnictWorkImage = AnnictResult<typeof WORK_IMAGE_FRAGMENT>;

export function resolveWorkImageUrl(
  image: AnnictWorkImage | null,
): string | null {
  return (
    image?.internalUrl ??
    image?.recommendedImageUrl ??
    image?.facebookOgImageUrl ??
    image?.twitterBiggerAvatarUrl ??
    image?.twitterAvatarUrl ??
    image?.twitterNormalAvatarUrl ??
    image?.twitterMiniAvatarUrl ??
    null
  );
}

export function normalizeAnnictSeasonName(
  seasonName: string | null,
  seasonYear: number | null,
): string | null {
  if (!seasonName) return null;
  const lower = seasonName.toLowerCase();
  if (lower.includes("-") || seasonYear == null) return lower;
  return `${seasonYear}-${lower}`;
}

export type AnnictLibraryEntry = {
  annictWorkId: number;
  nodeId: string;
  state: string | null;
  title: string;
  titleKana: string | null;
  titleEn: string | null;
  seasonName: string | null;
  seasonYear: number | null;
  imageUrl: string | null;
  malAnimeId: number | null;
  media?: string | null;
  watchersCount?: number | null;
};

/** 検索など、利用者の視聴状態を含まない経路で取得した作品。 */
export type AnnictCatalogEntry = AnnictLibraryEntry & { state: null };

export function parseMalAnimeId(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}
