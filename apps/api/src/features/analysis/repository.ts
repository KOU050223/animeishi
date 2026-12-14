import { eq, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { analyses, WATCH_STATES } from "@api/db/schema";
import type { Analysis } from "@api/db/schema";
import { VALID_GENRES } from "../me/schema";
import { createGenerationSlot } from "./generationSlot";
import type { AnalysisSection } from "./report";
import { z } from "zod";

const ANALYSIS_CACHE_TTL_SEC = 24 * 60 * 60;
const ANALYSIS_RATE_LIMIT_WINDOW_SEC = 24 * 60 * 60;
export const ANALYSIS_MAX_GENERATIONS_PER_WINDOW = 5;

export class AnalysisRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(
      "視聴傾向分析の実行回数が上限に達しました。しばらくしてから再度お試しください",
    );
    this.name = "AnalysisRateLimitError";
  }
}

export type SavedAnalysis = {
  summary: string;
  epithet: string | null;
  recommendedGenres: string[];
  sections: AnalysisSection[];
  generatedAt: Date;
  workCount: number;
  inputHash: string | null;
};

const ANALYSIS_PAYLOAD_VERSION = 2;

// payload_json は自分で書き込んだ JSON なので、形が合わなければ壊れた行として扱う。
const storedPayloadSchema = z.object({
  v: z.literal(ANALYSIS_PAYLOAD_VERSION),
  genres: z.array(z.string()),
  // 称号（issue #793）より前に保存した行には無い。
  epithet: z.string().nullable().optional(),
  sections: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      insight: z.string(),
      facts: z.array(z.object({ label: z.string(), value: z.string() })),
      evidenceWorks: z.array(
        z.object({
          annictWorkId: z.number(),
          title: z.string(),
          state: z.enum(WATCH_STATES),
        }),
      ),
    }),
  ),
});

function parseStoredPayload(json: string) {
  try {
    const parsed = storedPayloadSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function toSavedAnalysis(row: Analysis): SavedAnalysis | undefined {
  if (row.summary === null || row.payloadJson === null) return undefined;
  if (row.generatedAt === null || row.workCount === null) return undefined;
  const payload = parseStoredPayload(row.payloadJson);
  return {
    summary: row.summary,
    epithet: payload?.epithet ?? null,
    recommendedGenres: (payload?.genres ?? []).filter((g) =>
      (VALID_GENRES as readonly string[]).includes(g),
    ),
    sections: payload?.sections ?? [],
    generatedAt: row.generatedAt,
    workCount: row.workCount,
    inputHash: row.inputHash,
  };
}

export function analysisRepository(db: DrizzleDb, currentUserId: string) {
  const slot = createGenerationSlot(db, currentUserId, {
    table: analyses,
    clearPayloadColumns: sql`summary = NULL, payload_json = NULL, work_count = NULL, generated_at = NULL`,
    rateLimitWindowSec: ANALYSIS_RATE_LIMIT_WINDOW_SEC,
    maxGenerationsPerWindow: ANALYSIS_MAX_GENERATIONS_PER_WINDOW,
    createRateLimitError: (waitSec) => new AnalysisRateLimitError(waitSec),
  });

  return {
    async getMyAnalysis(): Promise<SavedAnalysis | undefined> {
      const row = await db.query.analyses.findFirst({
        where: eq(analyses.userId, currentUserId),
      });
      return row ? toSavedAnalysis(row) : undefined;
    },

    async findFreshCache(
      inputHash: string,
      nowSec: number,
    ): Promise<SavedAnalysis | undefined> {
      const row = await db.query.analyses.findFirst({
        where: eq(analyses.userId, currentUserId),
      });
      if (!row || row.generatedAt === null) return undefined;
      if (row.inputHash !== inputHash) return undefined;
      const generatedAtSec = Math.floor(row.generatedAt.getTime() / 1000);
      if (nowSec - generatedAtSec >= ANALYSIS_CACHE_TTL_SEC) return undefined;
      return toSavedAnalysis(row);
    },

    claimGeneration: slot.claimGeneration,
    releaseGeneration: slot.releaseGeneration,

    async saveMyAnalysis(data: {
      summary: string;
      epithet: string | null;
      recommendedGenres: string[];
      sections: AnalysisSection[];
      inputHash: string;
      workCount: number;
      generatedAt: Date;
    }): Promise<boolean> {
      return slot.saveWithCas(
        data.inputHash,
        sql`summary = ${data.summary},
          payload_json = ${JSON.stringify({
            v: ANALYSIS_PAYLOAD_VERSION,
            genres: data.recommendedGenres,
            epithet: data.epithet,
            sections: data.sections,
          })},
          work_count = ${data.workCount},
          generated_at = ${Math.floor(data.generatedAt.getTime() / 1000)}`,
      );
    },
  };
}
