import { sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import type { DrizzleDb } from "@api/db/client";

type GenerationSlotTable = SQLiteTable & {
  userId: SQLiteColumn;
  windowStartedAt: SQLiteColumn;
};

type GenerationSlotConfig = {
  table: GenerationSlotTable;
  clearPayloadColumns: SQL;
  rateLimitWindowSec: number;
  maxGenerationsPerWindow: number;
  createRateLimitError: (retryAfterSeconds: number) => Error;
};

export function createGenerationSlot(
  db: DrizzleDb,
  currentUserId: string,
  config: GenerationSlotConfig,
) {
  const {
    table,
    clearPayloadColumns,
    rateLimitWindowSec,
    maxGenerationsPerWindow,
    createRateLimitError,
  } = config;

  return {
    claimGeneration: async (
      nowSec: number,
      inputHash: string,
    ): Promise<number> => {
      const windowStartThresholdSec = nowSec - rateLimitWindowSec;

      const claimed = await db.run(sql`
        INSERT INTO ${table} (user_id, window_started_at, generation_count, input_hash)
        SELECT ${currentUserId}, ${nowSec}, 1, ${inputHash}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${table}
          WHERE user_id = ${currentUserId}
            AND window_started_at > ${windowStartThresholdSec}
        )
        ON CONFLICT(user_id) DO UPDATE SET
          window_started_at = ${nowSec},
          generation_count = 1,
          input_hash = ${inputHash},
          ${clearPayloadColumns}
        WHERE ${table.windowStartedAt} <= ${windowStartThresholdSec}
      `);
      if (claimed.meta.changes > 0) return nowSec;

      const incremented = await db.get<{ window_started_at: number }>(sql`
        UPDATE ${table}
        SET generation_count = generation_count + 1,
          input_hash = ${inputHash},
          ${clearPayloadColumns}
        WHERE user_id = ${currentUserId}
          AND window_started_at > ${windowStartThresholdSec}
          AND generation_count < ${maxGenerationsPerWindow}
        RETURNING window_started_at
      `);
      if (incremented) return incremented.window_started_at;

      const row = await db.get<{ window_started_at: number }>(sql`
        SELECT window_started_at FROM ${table}
        WHERE user_id = ${currentUserId}
      `);
      const waitSec = row
        ? Math.max(1, row.window_started_at + rateLimitWindowSec - nowSec)
        : rateLimitWindowSec;
      throw createRateLimitError(waitSec);
    },

    releaseGeneration: async (windowStartedAtSec: number): Promise<void> => {
      await db.run(sql`
        UPDATE ${table}
        SET generation_count = generation_count - 1
        WHERE user_id = ${currentUserId}
          AND window_started_at = ${windowStartedAtSec}
          AND generation_count > 0
      `);
    },

    saveWithCas: async (
      inputHash: string,
      setPayload: SQL,
    ): Promise<boolean> => {
      const result = await db.run(sql`
        UPDATE ${table}
        SET ${setPayload}
        WHERE user_id = ${currentUserId}
          AND input_hash = ${inputHash}
      `);
      return result.meta.changes > 0;
    },
  };
}
