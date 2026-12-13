import type { TFunction } from "i18next";
import type { AnimeTitle } from "@mobile/features/works/useAnimeList";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

export const SEASONS: Record<string, TranslationKey> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  // Annict は秋を autumn で返すが、過去データ/表記ゆれの fall も同じ「秋」に寄せる。
  fall: "秋",
  winter: "冬",
};

export const GRID_GAP = 14;

export const SEASON_KEYS = ["winter", "spring", "summer", "autumn"] as const;
export type SeasonKey = (typeof SEASON_KEYS)[number];

export const SEASON_FILTER_ALL = "all";
export type SeasonFilterKey = SeasonKey | typeof SEASON_FILTER_ALL;

export function currentSeason(now: Date = new Date()): {
  year: number;
  key: SeasonKey;
} {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return {
    year: jst.getUTCFullYear(),
    key: SEASON_KEYS[Math.floor(jst.getUTCMonth() / 3)]!,
  };
}

export function toSeasonParam(year: number, key: SeasonFilterKey): string {
  return key === SEASON_FILTER_ALL ? `${year}` : `${year}-${key}`;
}

export function parseSeasonParam(
  season: string | undefined,
): { year: number; key: SeasonKey } | null {
  if (!season) return null;
  const match = /^(\d{4})-(winter|spring|summer|autumn)$/.exec(season);
  if (!match) return null;
  return { year: Number(match[1]), key: match[2] as SeasonKey };
}

export function parseSeasonFilterParam(
  season: string | undefined,
): { year: number; key: SeasonFilterKey } | null {
  const quarter = parseSeasonParam(season);
  if (quarter) return quarter;
  if (season && /^\d{4}$/.test(season)) {
    return { year: Number(season), key: SEASON_FILTER_ALL };
  }
  return null;
}

export function workBroadcastSeason(
  work: Pick<AnimeTitle, "seasonYear" | "seasonName">,
): { year: number; key: SeasonKey } | null {
  if (!work.seasonYear || !work.seasonName) return null;
  const name = work.seasonName.includes("-")
    ? work.seasonName.split("-")[1]
    : work.seasonName;
  const key = name === "fall" ? "autumn" : name;
  if (!SEASON_KEYS.includes(key as SeasonKey)) return null;
  return { year: work.seasonYear, key: key as SeasonKey };
}

export function formatSeasonLabel(
  year: number,
  key: SeasonFilterKey,
  t: TFunction,
): string {
  return key === SEASON_FILTER_ALL
    ? t("{{year}}年", { year })
    : t("{{year}}年 {{season}}", {
        year,
        season: SEASONS[key] ? t(SEASONS[key]) : "",
      });
}

/**
 * 年ピッカーで遡れる下限。Annict のシーズン別アーカイブは 1890 年まで遡れる
 * （annict.com/works/<year>-<season>）。
 */
export const SEASON_PICKER_MIN_YEAR = 1890;

const FUTURE_SEASON_COUNT = 2;

export function shiftSeason(
  year: number,
  key: SeasonKey,
  offset: number,
): { year: number; key: SeasonKey } {
  const total = year * SEASON_KEYS.length + SEASON_KEYS.indexOf(key) + offset;
  const index =
    ((total % SEASON_KEYS.length) + SEASON_KEYS.length) % SEASON_KEYS.length;
  return {
    year: Math.floor(total / SEASON_KEYS.length),
    key: SEASON_KEYS[index]!,
  };
}

export function maxSelectableSeason(now: Date = new Date()): {
  year: number;
  key: SeasonKey;
} {
  const current = currentSeason(now);
  return shiftSeason(current.year, current.key, FUTURE_SEASON_COUNT);
}

export function seasonPickerYears(now: Date = new Date()): number[] {
  const maxYear = maxSelectableSeason(now).year;
  return Array.from(
    { length: maxYear - SEASON_PICKER_MIN_YEAR + 1 },
    (_, i) => maxYear - i,
  );
}

export function selectableSeasonKeys(
  year: number,
  now: Date = new Date(),
): SeasonKey[] {
  const max = maxSelectableSeason(now);
  if (year > max.year) return [];
  if (year === max.year) {
    return SEASON_KEYS.slice(0, SEASON_KEYS.indexOf(max.key) + 1);
  }
  return [...SEASON_KEYS];
}

export function adjacentSeasonParams(
  year: number,
  key: SeasonFilterKey,
  now: Date = new Date(),
): string[] {
  if (key === SEASON_FILTER_ALL) {
    const params: string[] = [];
    if (year - 1 >= SEASON_PICKER_MIN_YEAR) params.push(`${year - 1}`);
    if (year + 1 <= maxSelectableSeason(now).year) params.push(`${year + 1}`);
    return params;
  }
  const prev = shiftSeason(year, key, -1);
  const next = shiftSeason(year, key, 1);
  const params: string[] = [];
  if (prev.year >= SEASON_PICKER_MIN_YEAR) {
    params.push(toSeasonParam(prev.year, prev.key));
  }
  if (selectableSeasonKeys(next.year, now).includes(next.key)) {
    params.push(toSeasonParam(next.year, next.key));
  }
  return params;
}

const POSTER_PALETTES = [
  { bg: "#fff7ed", border: "#fed7aa", accent: "#f97316", text: "#7c2d12" },
  { bg: "#eff6ff", border: "#bfdbfe", accent: "#2563eb", text: "#1e3a8a" },
  { bg: "#fdf2f8", border: "#fbcfe8", accent: "#db2777", text: "#831843" },
  { bg: "#ecfdf5", border: "#bbf7d0", accent: "#059669", text: "#064e3b" },
  { bg: "#f8fafc", border: "#cbd5e1", accent: "#475569", text: "#0f172a" },
];

const POSTER_PALETTES_DARK = [
  { bg: "#431407", border: "#9a3412", accent: "#fb923c", text: "#fed7aa" },
  { bg: "#172554", border: "#1d4ed8", accent: "#60a5fa", text: "#bfdbfe" },
  { bg: "#500724", border: "#be185d", accent: "#f472b6", text: "#fbcfe8" },
  { bg: "#022c22", border: "#047857", accent: "#34d399", text: "#a7f3d0" },
  { bg: "#0f172a", border: "#334155", accent: "#94a3b8", text: "#e2e8f0" },
];

export function formatYearSeason(
  year: number | null | undefined,
  season: string | null | undefined,
  t: TFunction,
) {
  if (!year) return "";
  return season
    ? t("{{year}}年{{season}}", {
        year,
        season: SEASONS[season] ? t(SEASONS[season]) : "",
      })
    : t("{{year}}年", { year });
}

export function formatWorkSeason(
  work: Pick<AnimeTitle, "seasonYear" | "seasonName">,
  t: TFunction,
) {
  return formatYearSeason(
    work.seasonYear,
    work.seasonName?.includes("-")
      ? work.seasonName.split("-")[1]
      : work.seasonName,
    t,
  );
}

export function getPosterInitial(title: string) {
  return Array.from(title.trim())[0] ?? "A";
}

export function getPosterPalette(
  title: string,
  scheme: "light" | "dark" = "light",
) {
  const index = Array.from(title).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );
  const palettes = scheme === "dark" ? POSTER_PALETTES_DARK : POSTER_PALETTES;
  return palettes[index % palettes.length]!;
}

export function getAnimeListLayout(width: number) {
  const numColumns =
    width >= 1440 ? 4 : width >= 1100 ? 3 : width >= 900 ? 2 : 1;
  const contentWidth =
    numColumns === 1
      ? Math.min(Math.max(width - 36, 0), 354)
      : Math.min(Math.max(width - 64, 0), 1600);
  const cardWidth =
    numColumns === 1
      ? contentWidth
      : (contentWidth - GRID_GAP * (numColumns - 1)) / numColumns;

  return {
    contentWidth,
    cardWidth,
    numColumns,
    isWide: contentWidth >= 900,
  };
}

export function getRowListGridLayout(width: number) {
  const numColumns = width >= 1440 ? 3 : width >= 900 ? 2 : 1;
  const contentWidth =
    numColumns === 1 ? width : Math.min(Math.max(width - 64, 0), 1440);
  const columnWidth =
    numColumns === 1
      ? contentWidth
      : (contentWidth - GRID_GAP * (numColumns - 1)) / numColumns;
  return { contentWidth, columnWidth, numColumns };
}
