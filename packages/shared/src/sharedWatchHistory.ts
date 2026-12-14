import type { WatchState } from "./watchState";

/**
 * GET /share/watch-history/:token を Accept: application/json で取ったときの本文。
 * このルートは HTML・Markdown も返すため Hono RPC の型推論が本文を拾えず、
 * API とアプリはこの型で形を揃える。
 */
export type SharedWatchHistoryJson = {
  owner: { username: string };
  items: {
    annictWorkId: number;
    title: string;
    seasonName: string | null;
    seasonYear: number | null;
    state: WatchState;
    /** ISO 8601 */
    updatedAt: string;
    hostedImageUrl: string | null;
  }[];
};

/** 共有視聴履歴の `?sort=` が受ける並び順。先頭が既定 */
export const SHARED_WATCH_HISTORY_SORTS = [
  "updated",
  "added_desc",
  "added_asc",
  "year_desc",
  "year_asc",
] as const;
export type SharedWatchHistorySort = (typeof SHARED_WATCH_HISTORY_SORTS)[number];
