export const SEASON_BEST_KEYS = ["winter", "spring", "summer", "autumn"] as const;
export type SeasonBestKey = (typeof SEASON_BEST_KEYS)[number];

export const SEASON_BEST_MAX_WORKS = 3;
/** クールが終わってからホームにカードを出す日数。 */
export const SEASON_BEST_WINDOW_DAYS = 14;

export const SEASON_BEST_HASHTAG = "#アニ名刺今期ベスト";

const SEASON_PATTERN = /^(\d{4})-(winter|spring|summer|autumn)$/;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function parseSeason(season: string): { year: number; key: SeasonBestKey } | null {
  const match = SEASON_PATTERN.exec(season);
  if (!match) return null;
  return { year: Number(match[1]), key: match[2] as SeasonBestKey };
}

/** そのクールが終わる瞬間（次のクールの初日 0 時 JST）。 */
export function seasonEndsAt(season: string): Date | null {
  const parsed = parseSeason(season);
  if (!parsed) return null;
  const startMonth = SEASON_BEST_KEYS.indexOf(parsed.key) * 3;
  return new Date(Date.UTC(parsed.year, startMonth + 3, 1) - JST_OFFSET_MS);
}

function seasonAt(now: Date): string {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const key = SEASON_BEST_KEYS[Math.floor(jst.getUTCMonth() / 3)]!;
  return `${jst.getUTCFullYear()}-${key}`;
}

function previousSeason(season: string): string {
  const parsed = parseSeason(season)!;
  const index = SEASON_BEST_KEYS.indexOf(parsed.key);
  return index === 0
    ? `${parsed.year - 1}-autumn`
    : `${parsed.year}-${SEASON_BEST_KEYS[index - 1]}`;
}

/** 終わってから SEASON_BEST_WINDOW_DAYS 日以内のクール。なければ null。 */
export function recentlyEndedSeason(now: Date = new Date()): string | null {
  const season = previousSeason(seasonAt(now));
  const endsAt = seasonEndsAt(season)!;
  return now.getTime() - endsAt.getTime() < SEASON_BEST_WINDOW_DAYS * DAY_MS ? season : null;
}

/** Annict の seasonName は秋を fall で返すことがあるので autumn に揃える。 */
export function normalizeSeasonName(seasonName: string): string {
  return seasonName.replace(/-fall$/, "-autumn");
}
