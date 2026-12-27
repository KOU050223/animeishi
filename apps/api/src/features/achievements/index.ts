import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import { achievementsRepository } from "./repository";
import {
  computeWeeklyStreak,
  evaluateRecordStreak,
  evaluateSeasonCompletion,
  evaluateWatchCount,
  type Achievement,
  type SeasonCandidate,
  type SeasonEpisodeMaster,
} from "./service";
import { achievementId } from "./definitions";
import { getAchievementsRoute } from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  currentAnnictSeason,
  fetchAnnictWorkEpisodes,
  ANNICT_SEARCH_WORKS_MAX_IDS,
  fetchAnnictWorksEpisodeIds,
} from "@api/lib/annict/client";
import { resolveAnnictToken } from "@api/lib/annict/middleware";

function getBindings(c: Context): Omit<AuthEnv["Bindings"], "DB"> & {
  DB: D1Database;
} {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & {
    DB: D1Database;
  };
}

// 1 リクエスト分ずつ取得して判定し、達成が決まった時点で残りを取りに行かない。
const SEASON_CANDIDATE_CHUNK = ANNICT_SEARCH_WORKS_MAX_IDS;

function unavailableSeasonCompletion(): Achievement {
  return {
    id: achievementId("season_completion", null),
    kind: "season_completion",
    threshold: null,
    earned: false,
    available: false,
    progress: { current: 0, target: null },
  };
}

async function judgeSeasonCompletion(
  token: string,
  candidates: readonly SeasonCandidate[],
): Promise<Achievement> {
  if (candidates.length === 0) {
    return evaluateSeasonCompletion([], new Map(), true);
  }

  const sorted = [...candidates].toSorted(
    (a, b) => b.recordedEpisodeIds.size - a.recordedEpisodeIds.size,
  );

  const masters = new Map<number, SeasonEpisodeMaster>();
  let result = evaluateSeasonCompletion([], masters, true);
  for (let i = 0; i < sorted.length; i += SEASON_CANDIDATE_CHUNK) {
    const chunk = sorted.slice(i, i + SEASON_CANDIDATE_CHUNK);
    for (const w of await fetchAnnictWorksEpisodeIds(
      token,
      chunk.map((c) => c.annictWorkId),
    )) {
      if (w.hasMoreEpisodes) {
        const episodes = await fetchAnnictWorkEpisodes(token, w.annictWorkId);
        if (episodes) {
          masters.set(w.annictWorkId, {
            annictWorkId: w.annictWorkId,
            episodeIds: episodes.map((e) => e.annictEpisodeId),
          });
        }
      } else {
        masters.set(w.annictWorkId, {
          annictWorkId: w.annictWorkId,
          episodeIds: w.episodeIds,
        });
      }
    }
    result = evaluateSeasonCompletion(
      sorted.slice(0, i + chunk.length),
      masters,
      true,
    );
    if (result.earned) return result;
  }
  return result;
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const achievements = app.openapi(getAchievementsRoute, async (c) => {
  const db = createDb(getBindings(c).DB);
  const repo = achievementsRepository(db, c.var.clerkUserId);
  const season = currentAnnictSeason();
  const now = Date.now();

  const [watchedCount, recordedAts, seasonCandidates] = await Promise.all([
    repo.countWatched(),
    repo.listRecordedAts(),
    repo.listSeasonRecordedEpisodes(season),
  ]);

  const streak = computeWeeklyStreak(recordedAts, now);
  const items: Achievement[] = [
    ...evaluateWatchCount(watchedCount),
    ...evaluateRecordStreak(streak),
  ];

  const token = await resolveAnnictToken(c);
  if (!token) {
    items.push(unavailableSeasonCompletion());
  } else {
    try {
      items.push(await judgeSeasonCompletion(token, seasonCandidates));
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "warn",
          event: "season_completion_judge_failed",
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      items.push(unavailableSeasonCompletion());
    }
  }

  const completion = items.find(
    (a) => a.kind === "season_completion" && a.earned,
  );
  if (completion?.work) {
    await repo.recordSeasonCompletion({
      seasonName: season,
      ...completion.work,
      earnedAt: new Date(now),
    });
  }

  return c.json(
    {
      achievements: items,
      season,
      stats: {
        watchedCount,
        currentStreakWeeks: streak.currentWeeks,
        bestStreakWeeks: streak.bestWeeks,
      },
    },
    200,
  );
});

export { achievements };
