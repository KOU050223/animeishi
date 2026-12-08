import { JST_OFFSET_MS } from "../../jst";

const ANNICT_SEASON_NAMES = ["winter", "spring", "summer", "autumn"] as const;

export function currentAnnictSeason(now: Date = new Date()): string {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  const season = ANNICT_SEASON_NAMES[Math.floor(jst.getUTCMonth() / 3)];
  return `${year}-${season}`;
}

export function expandSeasonQuery(season: string): string[] {
  if (/^\d{4}$/.test(season)) {
    return ANNICT_SEASON_NAMES.map((key) => `${season}-${key}`);
  }
  return [season];
}
