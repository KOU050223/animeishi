import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { DrizzleDb } from "@api/db/client";
import { recommendations } from "@api/db/schema";
import type { Recommendation } from "@api/db/schema";
import { createGenerationSlot } from "./generationSlot";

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
  const slot = createGenerationSlot(db, currentUserId, {
    table: recommendations,
    clearPayloadColumns: sql`works_json = NULL, generated_at = NULL`,
    rateLimitWindowSec: RECOMMENDATION_RATE_LIMIT_WINDOW_SEC,
    maxGenerationsPerWindow: RECOMMENDATION_MAX_GENERATIONS_PER_WINDOW,
    createRateLimitError: (waitSec) =>
      new RecommendationRateLimitError(waitSec),
  });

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

    claimGeneration: slot.claimGeneration,
    releaseGeneration: slot.releaseGeneration,

    async saveMyRecommendations(data: {
      works: RecommendedWork[];
      inputHash: string;
      generatedAt: Date;
    }): Promise<boolean> {
      return slot.saveWithCas(
        data.inputHash,
        sql`works_json = ${JSON.stringify(data.works)},
          generated_at = ${Math.floor(data.generatedAt.getTime() / 1000)}`,
      );
    },
  };
}
