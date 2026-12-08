import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { DrizzleDb } from "@/db/client";
import { recommendations } from "@/db/schema";
import type { Recommendation } from "@/db/schema";

const RECOMMENDATION_CACHE_TTL_SEC = 24 * 60 * 60;
const RECOMMENDATION_RATE_LIMIT_WINDOW_SEC = 24 * 60 * 60;
export const RECOMMENDATION_MAX_GENERATIONS_PER_WINDOW = 5;

export class RecommendationRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(
      "おすすめ生成の実行回数が上限に達しました。しばらくしてから再度お試しください",
    );
    this.name = "RecommendationRateLimitError";
  }
}

export type RecommendedWork = {
  annictWorkId: number;
  title: string;
  titleKana: string | null;
  titleEn: string | null;
  seasonName: string | null;
  seasonYear: number | null;
  reason: string;
};

export type SavedRecommendation = {
  works: RecommendedWork[];
  generatedAt: Date;
};

const recommendedWorkSchema = z.object({
  annictWorkId: z.number().int().positive(),
  title: z.string().min(1),
  titleKana: z.string().nullable(),
  titleEn: z.string().nullable(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().int().nullable(),
  reason: z.string(),
});

function toSavedRecommendation(
  row: Recommendation,
): SavedRecommendation | undefined {
  if (row.worksJson === null || row.generatedAt === null) return undefined;
  let works: unknown;
  try {
    works = JSON.parse(row.worksJson);
  } catch {
    works = [];
  }
  const parsed = z.array(recommendedWorkSchema).safeParse(works);
  return {
    works: parsed.success ? parsed.data : [],
    generatedAt: row.generatedAt,
  };
}

export function recommendationRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async getMyRecommendations(): Promise<SavedRecommendation | undefined> {
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, currentUserId),
      });
      return row ? toSavedRecommendation(row) : undefined;
    },

    async findFreshCache(
      inputHash: string,
      nowSec: number,
    ): Promise<SavedRecommendation | undefined> {
      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, currentUserId),
      });
      if (!row || row.generatedAt === null) return undefined;
      if (row.inputHash !== inputHash) return undefined;
      const generatedAtSec = Math.floor(row.generatedAt.getTime() / 1000);
      if (nowSec - generatedAtSec >= RECOMMENDATION_CACHE_TTL_SEC)
        return undefined;
      return toSavedRecommendation(row);
    },

    async claimGeneration(nowSec: number, inputHash: string): Promise<number> {
      const windowStartThresholdSec =
        nowSec - RECOMMENDATION_RATE_LIMIT_WINDOW_SEC;

      const claimed = await db.run(sql`
        INSERT INTO ${recommendations} (user_id, window_started_at, generation_count, input_hash)
        SELECT ${currentUserId}, ${nowSec}, 1, ${inputHash}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${recommendations}
          WHERE user_id = ${currentUserId}
            AND window_started_at > ${windowStartThresholdSec}
        )
        ON CONFLICT(user_id) DO UPDATE SET
          window_started_at = ${nowSec},
          generation_count = 1,
          input_hash = ${inputHash},
          works_json = NULL,
          generated_at = NULL
        WHERE ${recommendations.windowStartedAt} <= ${windowStartThresholdSec}
      `);
      if (claimed.meta.changes > 0) return nowSec;

      const incremented = await db.get<{ window_started_at: number }>(sql`
        UPDATE ${recommendations}
        SET generation_count = generation_count + 1,
          input_hash = ${inputHash},
          works_json = NULL,
          generated_at = NULL
        WHERE user_id = ${currentUserId}
          AND window_started_at > ${windowStartThresholdSec}
          AND generation_count < ${RECOMMENDATION_MAX_GENERATIONS_PER_WINDOW}
        RETURNING window_started_at
      `);
      if (incremented) return incremented.window_started_at;

      const row = await db.query.recommendations.findFirst({
        where: eq(recommendations.userId, currentUserId),
        columns: { windowStartedAt: true },
      });
      const waitSec = row
        ? Math.max(
            1,
            Math.floor(row.windowStartedAt.getTime() / 1000) +
              RECOMMENDATION_RATE_LIMIT_WINDOW_SEC -
              nowSec,
          )
        : RECOMMENDATION_RATE_LIMIT_WINDOW_SEC;
      throw new RecommendationRateLimitError(waitSec);
    },

    async releaseGeneration(windowStartedAtSec: number): Promise<void> {
      await db.run(sql`
        UPDATE ${recommendations}
        SET generation_count = generation_count - 1
        WHERE user_id = ${currentUserId}
          AND window_started_at = ${windowStartedAtSec}
          AND generation_count > 0
      `);
    },

    async saveMyRecommendations(data: {
      works: RecommendedWork[];
      inputHash: string;
      generatedAt: Date;
    }): Promise<boolean> {
      const result = await db.run(sql`
        UPDATE ${recommendations}
        SET works_json = ${JSON.stringify(data.works)},
          generated_at = ${Math.floor(data.generatedAt.getTime() / 1000)}
        WHERE user_id = ${currentUserId}
          AND input_hash = ${data.inputHash}
      `);
      return result.meta.changes > 0;
    },
  };
}
