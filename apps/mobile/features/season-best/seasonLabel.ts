import type { TFunction } from "i18next";
import { parseSeason } from "@animeishi/shared";
import { SEASONS } from "@mobile/components/anime-list/animeListUtils";

/** "2026-autumn" → 「2026年秋」 */
export function seasonBestLabel(season: string, t: TFunction): string {
  const parsed = parseSeason(season);
  if (!parsed) return season;
  return t("{{year}}年{{season}}", {
    year: parsed.year,
    season: t(SEASONS[parsed.key]!),
  });
}
