import type { AnnictCatalogEntry } from "@api/lib/annict/client";
import { readWorkCache, workCacheUrl, writeWorkCache } from "./workSearchCache";

const SEASON_WORKS_CACHE_TTL_MS = 30 * 60 * 1000;

export function seasonWorksCacheUrl(season: string): string {
  return workCacheUrl(`season-works/${encodeURIComponent(season)}`);
}

export function readSeasonWorksCache(
  season: string,
): Promise<AnnictCatalogEntry[] | null> {
  return readWorkCache<AnnictCatalogEntry[]>(
    seasonWorksCacheUrl(season),
    SEASON_WORKS_CACHE_TTL_MS,
  );
}

export function writeSeasonWorksCache(
  season: string,
  works: AnnictCatalogEntry[],
): Promise<void> {
  return writeWorkCache(
    seasonWorksCacheUrl(season),
    works,
    SEASON_WORKS_CACHE_TTL_MS,
  );
}
