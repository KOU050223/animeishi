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

/** 作品詳細のスタッフ・キャストのタグから開く、人物・団体の作品一覧（#551）。 */
export type CreditTarget = {
  kind: "person" | "organization";
  annictId: number;
  name: string;
};

export function creditWorksHref(target: CreditTarget) {
  return {
    pathname:
      target.kind === "organization"
        ? ("/organizations/[id]" as const)
        : ("/people/[id]" as const),
    params: { id: String(target.annictId), name: target.name },
  };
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
