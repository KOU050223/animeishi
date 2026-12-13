declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    AVATARS: R2Bucket;
    DANIME_EPISODE_IMPORT: Workflow;
    ANNICT_ENCRYPTION_KEY?: string;
    DANIME_WRITE_INTERVAL_MS?: string;
    DANIME_RATE_LIMIT_WAIT_MS?: string;
    DANIME_TRANSIENT_RETRY_WAIT_MS?: string;
    DANIME_WORKFLOW_STEP_BUDGET?: string;
    DANIME_SUBREQUEST_BUDGET?: string;
    DANIME_D1_SUBREQUEST_BUDGET?: string;
    DANIME_MAX_HANDOFFS?: string;
    TEST_MIGRATIONS: { name: string; queries: string[] }[];
  }
}

// vitest が optional-runtime-types 経由で lib.dom.d.ts を引き込むと、
// CacheStorage は @cloudflare/workers-types ではなく DOM 側に解決されて
// default を持たなくなる。Workers の既定キャッシュ（caches.default）を
// テストでも使えるよう宣言マージで補う。
interface CacheStorage {
  readonly default: Cache;
}
