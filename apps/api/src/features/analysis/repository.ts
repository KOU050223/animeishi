import { eq, sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { analyses } from "@/db/schema";
import type { Analysis } from "@/db/schema";
import { VALID_GENRES } from "../me/schema";
import { createGenerationSlot } from "./generationSlot";
import type { AnalysisSection } from "./report";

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
  recommendedGenres: string[];
  sections: AnalysisSection[];
  generatedAt: Date;
  workCount: number;
  inputHash: string | null;
};

const ANALYSIS_PAYLOAD_VERSION = 2;

function parseStoredSections(raw: unknown): AnalysisSection[] {
  if (!Array.isArray(raw)) return [];
  const sections: AnalysisSection[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    if (
      typeof s.key !== "string" ||
      typeof s.title !== "string" ||
      typeof s.insight !== "string"
    ) {
      continue;
    }
    const facts = (Array.isArray(s.facts) ? s.facts : []).flatMap((f) => {
      if (!f || typeof f !== "object") return [];
      const fact = f as Record<string, unknown>;
      if (typeof fact.label !== "string" || typeof fact.value !== "string") {
        return [];
      }
      return [{ label: fact.label, value: fact.value }];
    });
    const evidenceWorks = (
      Array.isArray(s.evidenceWorks) ? s.evidenceWorks : []
    ).flatMap((w) => {
      if (!w || typeof w !== "object") return [];
      const work = w as Record<string, unknown>;
      if (
        typeof work.annictWorkId !== "number" ||
        typeof work.title !== "string" ||
        typeof work.state !== "string"
      ) {
        return [];
      }
      return [
        {
          annictWorkId: work.annictWorkId,
          title: work.title,
          state:
            work.state as AnalysisSection["evidenceWorks"][number]["state"],
        },
      ];
    });
    sections.push({
      key: s.key,
      title: s.title,
      insight: s.insight,
      facts,
      evidenceWorks,
    });
  }
  return sections;
}

function toSavedAnalysis(row: Analysis): SavedAnalysis | undefined {
  if (row.summary === null || row.genresJson === null) return undefined;
  if (row.generatedAt === null || row.workCount === null) return undefined;
  let payload: unknown;
  try {
    payload = JSON.parse(row.genresJson);
  } catch {
    payload = null;
  }
  const v2 =
    payload !== null &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    (payload as { v?: unknown }).v === ANALYSIS_PAYLOAD_VERSION
      ? (payload as { genres?: unknown; sections?: unknown })
      : null;
  const genres = Array.isArray(payload)
    ? payload
    : Array.isArray(v2?.genres)
      ? v2.genres
      : [];
  const sections = parseStoredSections(v2?.sections);
  const recommendedGenres = genres.filter((g): g is string =>
    (VALID_GENRES as readonly string[]).includes(g),
  );
  return {
    summary: row.summary,
    recommendedGenres,
    sections,
    generatedAt: row.generatedAt,
    workCount: row.workCount,
    inputHash: row.inputHash,
  };
}

export function analysisRepository(db: DrizzleDb, currentUserId: string) {
  const slot = createGenerationSlot(db, currentUserId, {
    table: analyses,
    clearPayloadColumns: sql`summary = NULL, genres_json = NULL, work_count = NULL, generated_at = NULL`,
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
      recommendedGenres: string[];
      sections: AnalysisSection[];
      inputHash: string;
      workCount: number;
      generatedAt: Date;
    }): Promise<boolean> {
      return slot.saveWithCas(
        data.inputHash,
        sql`summary = ${data.summary},
          genres_json = ${JSON.stringify({
            v: ANALYSIS_PAYLOAD_VERSION,
            genres: data.recommendedGenres,
            sections: data.sections,
          })},
          work_count = ${data.workCount},
          generated_at = ${Math.floor(data.generatedAt.getTime() / 1000)}`,
      );
    },
  };
}
