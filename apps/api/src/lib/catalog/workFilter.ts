import { or, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { annictWorks } from "@api/db/schema";

export const PAGE_LIMIT_DEFAULT = 30;
export const PAGE_LIMIT_MAX = 100;

function hiraganaToKana(input: string): string {
  return input.replace(/[\u3041-\u3096]/g, (match) =>
    String.fromCharCode(match.charCodeAt(0) + 0x60),
  );
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function buildWorkSearchCondition(
  rawQuery: string | undefined,
): SQL | undefined {
  const trimmed = rawQuery?.trim();
  if (!trimmed) return undefined;
  const lowered = `%${escapeLike(trimmed.toLowerCase())}%`;
  const kana = hiraganaToKana(trimmed);
  const conditions: SQL[] = [
    sql`lower(${annictWorks.title}) LIKE ${lowered} ESCAPE '\\'`,
    sql`lower(${annictWorks.titleEn}) LIKE ${lowered} ESCAPE '\\'`,
    sql`lower(${annictWorks.titleKana}) LIKE ${lowered} ESCAPE '\\'`,
  ];
  if (kana !== trimmed) {
    const kanaPattern = `%${escapeLike(kana)}%`;
    conditions.push(
      sql`${annictWorks.titleKana} LIKE ${kanaPattern} ESCAPE '\\'`,
    );
  }
  return or(...conditions);
}

const SEASON_RANK_MAP: Record<string, number> = {
  winter: 1,
  spring: 2,
  summer: 3,
  autumn: 4,
  fall: 4,
};

function broadcastSeasonRank(seasonName: string | null | undefined): number {
  if (!seasonName) return 0;
  const suffix = seasonName
    .slice(seasonName.lastIndexOf("-") + 1)
    .toLowerCase();
  return SEASON_RANK_MAP[suffix] ?? 0;
}

export const seasonHasYearExpr = sql<number>`CASE WHEN ${annictWorks.seasonYear} IS NOT NULL THEN 1 ELSE 0 END`;
export const seasonYearCoalesceExpr = sql<number>`COALESCE(${annictWorks.seasonYear}, 0)`;
export const seasonRankExpr = sql<number>`CASE
  WHEN lower(${annictWorks.seasonName}) LIKE '%autumn' OR lower(${annictWorks.seasonName}) LIKE '%fall' THEN 4
  WHEN lower(${annictWorks.seasonName}) LIKE '%summer' THEN 3
  WHEN lower(${annictWorks.seasonName}) LIKE '%spring' THEN 2
  WHEN lower(${annictWorks.seasonName}) LIKE '%winter' THEN 1
  ELSE 0
END`;

export const watchersHasValueExpr = sql<number>`CASE WHEN ${annictWorks.watchersCount} IS NOT NULL THEN 1 ELSE 0 END`;
export const watchersCoalesceExpr = sql<number>`COALESCE(${annictWorks.watchersCount}, 0)`;

export type TimestampCursor = { ts: number; id: number };
export type SeasonYearCursor = {
  hasYear: 0 | 1;
  year: number;
  seasonRank: number;
  id: number;
};
export type WatchersCountCursor = {
  hasWatchers: 0 | 1;
  watchersCount: number;
  id: number;
};
export type TitleCursor = { title: string; id: number };

export function parseTimestampCursor(raw: string): TimestampCursor | undefined {
  const m = /^(\d+)_(\d+)$/.exec(raw);
  if (!m) return undefined;
  const ts = Number(m[1]);
  const id = Number(m[2]);
  if (!Number.isSafeInteger(ts) || !Number.isSafeInteger(id) || id <= 0) {
    return undefined;
  }
  return { ts, id };
}

export function encodeTimestampCursor(date: Date, id: number): string {
  return `${Math.floor(date.getTime() / 1000)}_${id}`;
}

export function buildTimestampCursorCondition(
  tsCol: SQLiteColumn,
  idCol: SQLiteColumn,
  cursor: TimestampCursor,
): SQL {
  return sql`(${tsCol} < ${cursor.ts} OR (${tsCol} = ${cursor.ts} AND ${idCol} < ${cursor.id}))`;
}

export function parseSeasonYearCursor(
  raw: string,
): SeasonYearCursor | undefined {
  const m = /^([01])_(\d+)_([0-4])_(\d+)$/.exec(raw);
  if (!m) return undefined;
  const hasYear = Number(m[1]) as 0 | 1;
  const year = Number(m[2]);
  const seasonRank = Number(m[3]);
  const id = Number(m[4]);
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(id) || id <= 0) {
    return undefined;
  }
  if (hasYear === 0 && year !== 0) return undefined;
  return { hasYear, year, seasonRank, id };
}

export function encodeSeasonYearCursor(
  seasonYear: number | null,
  seasonName: string | null,
  id: number,
): string {
  const hasYear = seasonYear != null ? 1 : 0;
  const year = seasonYear ?? 0;
  const rank = broadcastSeasonRank(seasonName);
  return `${hasYear}_${year}_${rank}_${id}`;
}

export function buildSeasonYearCursorCondition(
  idCol: SQLiteColumn,
  cursor: SeasonYearCursor,
): SQL {
  return sql`(
    ${seasonHasYearExpr} < ${cursor.hasYear}
    OR (${seasonHasYearExpr} = ${cursor.hasYear} AND ${seasonYearCoalesceExpr} < ${cursor.year})
    OR (${seasonHasYearExpr} = ${cursor.hasYear} AND ${seasonYearCoalesceExpr} = ${cursor.year} AND ${seasonRankExpr} < ${cursor.seasonRank})
    OR (${seasonHasYearExpr} = ${cursor.hasYear} AND ${seasonYearCoalesceExpr} = ${cursor.year} AND ${seasonRankExpr} = ${cursor.seasonRank} AND ${idCol} < ${cursor.id})
  )`;
}

export function parseWatchersCountCursor(
  raw: string,
): WatchersCountCursor | undefined {
  const m = /^([01])_(\d+)_(\d+)$/.exec(raw);
  if (!m) return undefined;
  const hasWatchers = Number(m[1]) as 0 | 1;
  const watchersCount = Number(m[2]);
  const id = Number(m[3]);
  if (
    !Number.isSafeInteger(watchersCount) ||
    !Number.isSafeInteger(id) ||
    id <= 0
  ) {
    return undefined;
  }
  if (hasWatchers === 0 && watchersCount !== 0) return undefined;
  return { hasWatchers, watchersCount, id };
}

export function encodeWatchersCountCursor(
  watchersCount: number | null,
  id: number,
): string {
  const hasWatchers = watchersCount != null ? 1 : 0;
  return `${hasWatchers}_${watchersCount ?? 0}_${id}`;
}

export function buildWatchersCountCursorCondition(
  idCol: SQLiteColumn,
  cursor: WatchersCountCursor,
): SQL {
  return sql`(
    ${watchersHasValueExpr} < ${cursor.hasWatchers}
    OR (${watchersHasValueExpr} = ${cursor.hasWatchers} AND ${watchersCoalesceExpr} < ${cursor.watchersCount})
    OR (${watchersHasValueExpr} = ${cursor.hasWatchers} AND ${watchersCoalesceExpr} = ${cursor.watchersCount} AND ${idCol} < ${cursor.id})
  )`;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return undefined;
  const padded =
    encoded.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (encoded.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

export function encodeTitleCursor(title: string, id: number): string {
  return toBase64Url(JSON.stringify({ t: title, id }));
}

export function parseTitleCursor(raw: string): TitleCursor | undefined {
  const decoded = fromBase64Url(raw);
  if (decoded === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(decoded);
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const { t, id } = parsed as { t?: unknown; id?: unknown };
    if (
      typeof t !== "string" ||
      typeof id !== "number" ||
      !Number.isSafeInteger(id) ||
      id <= 0
    ) {
      return undefined;
    }
    return { title: t, id };
  } catch {
    return undefined;
  }
}

export function buildTitleCursorCondition(
  idCol: SQLiteColumn,
  cursor: TitleCursor,
): SQL {
  return sql`(${annictWorks.title} > ${cursor.title} OR (${annictWorks.title} = ${cursor.title} AND ${idCol} < ${cursor.id}))`;
}
