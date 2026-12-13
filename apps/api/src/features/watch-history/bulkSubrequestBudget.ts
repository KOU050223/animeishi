import { WATCH_HISTORY_BULK_MAX_ENTRIES } from "@animeishi/shared";
import { ANNICT_DEFAULT_MAX_ATTEMPTS } from "@api/lib/annict/retry";

// Workers Free の外部向けサブリクエスト上限。D1・KV などの Cloudflare 内部向けは
// 別枠の 1,000 件で、bulk 1 リクエストの D1 呼び出し（作品 1 件あたり 5 件程度）では届かない。
const EXTERNAL_SUBREQUEST_LIMIT = 50;
// 認証（Clerk）・Sentry・PostHog・障害通知（Discord）に残しておく分。
const EXTERNAL_SUBREQUESTS_RESERVED = 10;

export const BULK_EXTERNAL_SUBREQUEST_BUDGET =
  EXTERNAL_SUBREQUEST_LIMIT - EXTERNAL_SUBREQUESTS_RESERVED;

/** 現在のステータスの一括取得 1 回と、作品ごとの nodeId 解決・updateStatus（すべて再試行込み）。 */
export function bulkExternalSubrequestsWorstCase(entries: number): number {
  const statusLookup = ANNICT_DEFAULT_MAX_ATTEMPTS;
  const perEntry = 2 * ANNICT_DEFAULT_MAX_ATTEMPTS;
  return statusLookup + perEntry * entries;
}

export const BULK_ENTRY_CONCURRENCY = Math.min(
  2,
  WATCH_HISTORY_BULK_MAX_ENTRIES,
);
