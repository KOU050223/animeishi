import type { Metadata } from "expo-router/server";
import {
  currentSeason,
  parseSeasonParam,
  shiftSeason,
  toSeasonParam,
  type SeasonKey,
} from "@mobile/components/anime-list/animeListUtils";
import type { PublicSeasonWorksResponse } from "@mobile/lib/queries/works";
import { publicMetadata } from "@mobile/lib/web/publicMetadata";

export type PublicSeasonWork = PublicSeasonWorksResponse["works"][number];

const SEASON_NAMES_JA: Record<SeasonKey, string> = {
  winter: "冬",
  spring: "春",
  summer: "夏",
  autumn: "秋",
};

const FETCH_TIMEOUT_MS = 10_000;
const MAX_PAGES = 20;
const RETRY_DELAYS_MS = [500, 1500] as const;

/**
 * SSG でビルド時に生成する対象シーズン（今期・前期）。
 */
export function staticSeasonParams(now: Date = new Date()): string[] {
  const current = currentSeason(now);
  const previous = shiftSeason(current.year, current.key, -1);
  return [
    toSeasonParam(current.year, current.key),
    toSeasonParam(previous.year, previous.key),
  ];
}

function formatSeasonJapaneseName(year: number, key: SeasonKey): string {
  return `${year}年${SEASON_NAMES_JA[key]}`;
}

export function seasonMetadata(season: string | undefined): Metadata | null {
  const parsed = parseSeasonParam(season);
  if (!parsed) return null;

  const seasonParam = toSeasonParam(parsed.year, parsed.key);
  const label = formatSeasonJapaneseName(parsed.year, parsed.key);
  const title = `${label}アニメ一覧 - アニ名刺`;
  const description = `${label}放送のアニメ作品一覧。人気順・タイトル順でチェックして、アニ名刺で視聴記録や名刺づくりに活用できます。`;

  return {
    ...publicMetadata(`/season/${seasonParam}`, title, description),
    title,
  };
}

function dedupeByWorkId(
  works: readonly PublicSeasonWork[],
): PublicSeasonWork[] {
  const seen = new Set<number>();
  return works.filter((w) => {
    if (seen.has(w.annictWorkId)) return false;
    seen.add(w.annictWorkId);
    return true;
  });
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  maxRetries: number,
): Promise<PublicSeasonWorksResponse> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await delay(RETRY_DELAYS_MS[attempt - 1] ?? 1500);
    }
    try {
      const response = await fetchFn(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status} (${url})`);
        // 4xx はリトライしても回復しないため即座に失敗させる
        if (response.status >= 400 && response.status < 500) {
          throw err;
        }
        lastError = err;
        continue;
      }
      const data =
        (await response.json()) as Partial<PublicSeasonWorksResponse>;
      if (!data || !Array.isArray(data.works)) {
        throw new Error(`Invalid season works response (${url})`);
      }
      return {
        works: data.works,
        hasNextPage: Boolean(data.hasNextPage),
        endCursor: typeof data.endCursor === "string" ? data.endCursor : null,
      };
    } catch (error) {
      lastError = error;
      if (
        error instanceof Error &&
        (error.message.startsWith("HTTP 4") ||
          error.message.startsWith("Invalid season works response"))
      ) {
        throw error;
      }
    }
  }
  throw lastError;
}

/**
 * ビルド時（SSG）に公開 API から指定シーズンの全作品を取得する。
 * API URL 未設定・疎通不可・API 障害時はビルドを落とさず null を返し、
 * クライアント側の React Query 取得へフォールバックする。
 */
export async function fetchStaticSeasonWorks(
  season: string | undefined,
  options?: {
    apiOrigin?: string;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<PublicSeasonWork[] | null> {
  const parsed = parseSeasonParam(season);
  if (!parsed) return null;

  const rawOrigin = options?.apiOrigin ?? process.env.EXPO_PUBLIC_API_URL ?? "";
  const apiOrigin = rawOrigin.trim().replace(/\/+$/, "");
  if (!apiOrigin) return null;

  const seasonParam = toSeasonParam(parsed.year, parsed.key);
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? FETCH_TIMEOUT_MS;
  // ローカル開発・bundle-check 等のループバック向けは即座にフォールバックする
  const maxRetries = isLoopbackOrigin(apiOrigin) ? 0 : RETRY_DELAYS_MS.length;

  try {
    const allWorks: PublicSeasonWork[] = [];
    let cursor: string | null = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      const searchParams = new URLSearchParams({ season: seasonParam });
      if (cursor) searchParams.set("after", cursor);
      const url = `${apiOrigin}/public/works/season?${searchParams.toString()}`;
      const json = await fetchJsonWithRetry(
        url,
        fetchFn,
        timeoutMs,
        maxRetries,
      );
      allWorks.push(...json.works);
      if (!json.hasNextPage || !json.endCursor) {
        break;
      }
      cursor = json.endCursor;
    }

    return dedupeByWorkId(allWorks);
  } catch (error) {
    console.warn(
      `[season-ssg] Failed to fetch works for ${seasonParam} from ${apiOrigin}; falling back to client fetch:`,
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}
