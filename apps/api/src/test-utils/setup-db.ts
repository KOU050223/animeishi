import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@api/db/schema";

const MIGRATIONS_TABLE = "d1_migrations";

// cloudflare:test の applyD1Migrations は使わない。cloudflare:test を import すると
// main の Worker（src/index.ts）が読み込まれ、@sentry/cloudflare などを vi.mock する
// テストでモックに無い export を参照して失敗する。
async function applyMigrations(d1: D1Database) {
  await d1
    .prepare(
      `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (name TEXT PRIMARY KEY NOT NULL)`,
    )
    .run();
  const { results } = await d1
    .prepare(`SELECT name FROM ${MIGRATIONS_TABLE}`)
    .all<{ name: string }>();
  const applied = new Set(results.map((row) => row.name));
  for (const migration of env.TEST_MIGRATIONS) {
    if (applied.has(migration.name)) continue;
    await d1.batch([
      ...migration.queries.map((sql) => d1.prepare(sql)),
      d1
        .prepare(`INSERT OR IGNORE INTO ${MIGRATIONS_TABLE} (name) VALUES (?)`)
        .bind(migration.name),
    ]);
  }
}

async function listUserTables(d1: D1Database): Promise<string[]> {
  const { results } = await d1
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table'
         AND name NOT LIKE 'sqlite_%'
         AND name NOT LIKE '_cf_%'
         AND name != ?`,
    )
    .bind(MIGRATIONS_TABLE)
    .all<{ name: string }>();
  return results.map((row) => row.name);
}

export async function setupTestDb(d1: D1Database) {
  await applyMigrations(d1);
  const tables = await listUserTables(d1);
  // 外部キーの親子の順に DELETE を並べずに済むよう、検査をコミット時まで遅らせる
  // （batch は 1 トランザクションで、コミット時には全テーブルが空になっている）。
  await d1.batch([
    d1.prepare("PRAGMA defer_foreign_keys = ON"),
    ...tables.map((name) => d1.prepare(`DELETE FROM "${name}"`)),
    d1.prepare("DELETE FROM sqlite_sequence"),
  ]);
  return drizzle(d1, { schema });
}
