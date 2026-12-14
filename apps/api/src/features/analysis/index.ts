import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthVariables } from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { reportApiFailure } from "@api/observability";
import { watchHistoryRepository } from "../watch-history/repository";
import { workRatingsRepository } from "../work-ratings/repository";
import { usersRepository } from "../users/repository";
import {
  analysisRepository,
  AnalysisRateLimitError,
  type SavedAnalysis,
} from "./repository";
import {
  recommendationRepository,
  RecommendationRateLimitError,
  type RecommendedWork,
  type SavedRecommendation,
} from "./recommendationRepository";
import {
  computeRecommendationInputHash,
  matchCandidateWorks,
  runRecommendationCandidates,
  toRecommendedWork,
} from "./recommendationService";
import type { RecommendationCandidate } from "./recommendationService";
import { buildAnalysisInput, computeInputHash, runAnalysis } from "./service";
import { buildSectionDrafts } from "./report";
import {
  generateAnalysisRoute,
  generateRecommendationsRoute,
  getAnalysisRoute,
  getRecommendationsRoute,
} from "./schema";
import { resolveAnnictToken } from "@api/lib/annict/middleware";
import { currentAnnictSeason } from "@api/lib/annict/client";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { worksRepository } from "../works/repository";
import { attachResolvedImages } from "../works/service";

function getBindings(c: Context): { DB: D1Database; AI: Ai } {
  return c.env as { DB: D1Database; AI: Ai };
}

function toResponse(saved: SavedAnalysis) {
  return {
    summary: saved.summary,
    epithet: saved.epithet,
    recommendedGenres: saved.recommendedGenres,
    sections: saved.sections,
    generatedAt: saved.generatedAt.toISOString(),
    workCount: saved.workCount,
  };
}

function toRecommendationResponse(
  requestUrl: string,
  saved: SavedRecommendation,
) {
  return {
    works: saved.works.map((w) => ({
      ...w,
      hostedImageUrl: workImageUrl(requestUrl, w.annictWorkId),
    })),
    generatedAt: saved.generatedAt.toISOString(),
  };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const analysis = app
  .openapi(getAnalysisRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const saved = await analysisRepository(
      db,
      c.var.clerkUserId,
    ).getMyAnalysis();
    return c.json({ analysis: saved ? toResponse(saved) : null }, 200);
  })
  .openapi(generateAnalysisRoute, async (c) => {
    const env = getBindings(c);
    const db = createDb(env.DB);
    const userId = c.var.clerkUserId;

    const history = await watchHistoryRepository(
      db,
      userId,
    ).getMyWatchHistory();
    if (history.length === 0) {
      return c.json(
        {
          error: "Watch history is required",
          code: "watch_history_required",
        },
        400,
      );
    }

    const selectedGenres = await usersRepository(db, userId).getMyGenres();
    const ratings = await workRatingsRepository(db, userId).listMyRatings();
    const input = buildAnalysisInput(history, selectedGenres, ratings);
    const inputHash = await computeInputHash(input);

    const repo = analysisRepository(db, userId);
    const nowSec = Math.floor(Date.now() / 1000);

    const cached = await repo.findFreshCache(inputHash, nowSec);
    if (cached) {
      return c.json({ analysis: toResponse(cached), cached: true }, 200);
    }

    let claimedWindowSec: number;
    try {
      claimedWindowSec = await repo.claimGeneration(nowSec, inputHash);
    } catch (e) {
      if (e instanceof AnalysisRateLimitError) {
        c.header("Retry-After", String(e.retryAfterSeconds));
        return c.json(
          {
            error: "Generation rate limit reached",
            code: "generation_limit" as const,
          },
          429,
        );
      }
      throw e;
    }

    const drafts = buildSectionDrafts(history);
    let output: Awaited<ReturnType<typeof runAnalysis>>;
    try {
      output = await runAnalysis(env.AI, input, drafts);
    } catch (e) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      reportApiFailure(e, c, 502);
      return c.json(
        {
          error: "Analysis generation failed",
          code: "generation_failed",
        },
        502,
      );
    }

    const saved: SavedAnalysis = {
      ...output,
      generatedAt: new Date(),
      workCount: input.totalCount,
      inputHash,
    };
    let persisted: boolean;
    try {
      persisted = await repo.saveMyAnalysis({ ...saved, inputHash });
    } catch (e) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      throw e;
    }
    if (!persisted) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      const current = await repo.getMyAnalysis();
      if (current) {
        return c.json({ analysis: toResponse(current), cached: true }, 200);
      }
    }
    return c.json({ analysis: toResponse(saved), cached: false }, 200);
  })
  .openapi(getRecommendationsRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const saved = await recommendationRepository(
      db,
      c.var.clerkUserId,
    ).getMyRecommendations();
    return c.json(
      {
        recommendations: saved
          ? toRecommendationResponse(c.req.url, saved)
          : null,
      },
      200,
    );
  })
  .openapi(generateRecommendationsRoute, async (c) => {
    const env = getBindings(c);
    const db = createDb(env.DB);
    const userId = c.var.clerkUserId;

    const history = await watchHistoryRepository(
      db,
      userId,
    ).getMyWatchHistory();
    if (history.length === 0) {
      return c.json(
        {
          error: "Watch history is required",
          code: "watch_history_required",
        },
        400,
      );
    }

    const selectedGenres = await usersRepository(db, userId).getMyGenres();
    const ratings = await workRatingsRepository(db, userId).listMyRatings();
    const input = buildAnalysisInput(history, selectedGenres, ratings);
    const inputHash = await computeInputHash(input);
    const currentSeason = currentAnnictSeason();

    const savedAnalysis = await analysisRepository(db, userId).getMyAnalysis();
    const usableAnalysis =
      savedAnalysis?.inputHash === inputHash ? savedAnalysis : undefined;

    const cacheKey = await computeRecommendationInputHash(inputHash, {
      currentSeason,
      analysis: usableAnalysis,
    });

    const repo = recommendationRepository(db, userId);
    const nowSec = Math.floor(Date.now() / 1000);

    const cached = await repo.findFreshCache(cacheKey, nowSec);
    if (cached) {
      return c.json(
        {
          recommendations: toRecommendationResponse(c.req.url, cached),
          cached: true,
        },
        200,
      );
    }

    const annictToken = await resolveAnnictToken(c);
    if (!annictToken) {
      return c.json(
        {
          error: "Annict token is required",
          code: "annict_token_required" as const,
        },
        401,
      );
    }

    let claimedWindowSec: number;
    try {
      claimedWindowSec = await repo.claimGeneration(nowSec, cacheKey);
    } catch (e) {
      if (e instanceof RecommendationRateLimitError) {
        c.header("Retry-After", String(e.retryAfterSeconds));
        return c.json(
          {
            error: "Generation rate limit reached",
            code: "generation_limit" as const,
          },
          429,
        );
      }
      throw e;
    }

    let candidates: RecommendationCandidate[];
    try {
      candidates = await runRecommendationCandidates(env.AI, input, {
        currentSeason,
        analysis: usableAnalysis,
      });
    } catch (e) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      reportApiFailure(e, c, 502);
      return c.json(
        {
          error: "Recommendation generation failed",
          code: "generation_failed",
        },
        502,
      );
    }

    let works: RecommendedWork[];
    let hostedImageById: Map<number, string | null>;
    try {
      const matched = await matchCandidateWorks(
        annictToken,
        candidates,
        new Set(history.map((h) => h.annictWorkId)),
      );
      works = matched.map((m) => toRecommendedWork(m.work, m.reason));

      const enriched = await attachResolvedImages(
        worksRepository(db),
        matched.map((m) => m.work),
        c.req.url,
      );
      hostedImageById = new Map(
        enriched.map((w) => [w.annictWorkId, w.hostedImageUrl]),
      );
    } catch (e) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      throw e;
    }

    const generatedAt = new Date();
    let persisted: boolean;
    try {
      persisted = await repo.saveMyRecommendations({
        works,
        inputHash: cacheKey,
        generatedAt,
      });
    } catch (e) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      throw e;
    }
    if (!persisted) {
      await repo.releaseGeneration(claimedWindowSec).catch(() => {});
      const current = await repo.getMyRecommendations();
      if (current) {
        return c.json(
          {
            recommendations: toRecommendationResponse(c.req.url, current),
            cached: true,
          },
          200,
        );
      }
    }
    return c.json(
      {
        recommendations: {
          works: works.map((w) => ({
            ...w,
            hostedImageUrl: hostedImageById.get(w.annictWorkId) ?? null,
          })),
          generatedAt: generatedAt.toISOString(),
        },
        cached: false,
      },
      200,
    );
  });

export { analysis };
