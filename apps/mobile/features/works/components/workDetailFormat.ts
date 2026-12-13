import type { TFunction } from "i18next";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import type { AnimeTitle } from "@mobile/features/works/useAnimeList";

export type WorkDetailSheetTarget = Pick<
  AnimeTitle,
  | "annictWorkId"
  | "title"
  | "titleEn"
  | "seasonYear"
  | "seasonName"
  | "hostedImageUrl"
>;

const MEDIA_LABELS: Record<string, string> = {
  TV: "TV",
  OVA: "OVA",
  MOVIE: "映画",
  WEB: "Web",
  OTHER: "その他",
};

export function workMediaLabel(
  media: string | null | undefined,
  t: TFunction,
): string | null {
  if (!media) return null;
  return MEDIA_LABELS[media] ? t(MEDIA_LABELS[media] as TranslationKey) : media;
}

export function seasonListHref(seasonParam: string) {
  return {
    pathname: "/(tabs)/library",
    params: {
      section: "anime",
      season: seasonParam,
      nav: String(Date.now()),
    },
  } as const;
}

export function annictWorkUrl(annictWorkId: number) {
  return `https://annict.com/works/${annictWorkId}`;
}
