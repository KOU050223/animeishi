import { createDb } from "@api/db/client";
import { requireAuth } from "@api/middleware/auth";
import type { AuthVariables } from "@api/middleware/auth";
import { danimeMatchRoute } from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import { danimeEpisodeJobs } from "./episodeJobs";
import {
  AnnictApiError,
  AnnictBudgetExhaustedError,
  isAnnictGraphQLError,
  searchAnnictWorksByTitles,
} from "@api/lib/annict/client";
import { withAnnictRetry } from "@api/lib/annict/retry";
import { matchDanimeWorks } from "@animeishi/danime-core";
import type { AnnictSearcher } from "@animeishi/danime-core";
import { createLocalWorkSearcher } from "./localSearch";
import {
  MATCH_SUBREQUEST_BUDGET,
  createSubrequestBudget,
} from "./subrequestBudget";

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const importRoute = app
  .openapi(danimeMatchRoute, async (c) => {
    const { works, registeredWorkIds } = c.req.valid("json");
    let retries = 0;
    const budget = createSubrequestBudget(MATCH_SUBREQUEST_BUDGET);
    const budgetedFetch: typeof fetch = (input, init) => {
      if (!budget.tryConsume()) {
        return Promise.reject(new AnnictBudgetExhaustedError());
      }
      return fetch(input, init);
    };
    const db = createDb((c.env as { DB: D1Database }).DB);
    const localSearch = createLocalWorkSearcher(db, () => budget.tryConsume());
    let budgetExhaustedWarned = false;
    const searcher: AnnictSearcher = async (titles, context) => {
      const retriesBefore = retries;
      try {
        return await withAnnictRetry(
          () =>
            searchAnnictWorksByTitles(c.var.annictToken, titles, budgetedFetch),
          { onRetry: () => retries++ },
        );
      } catch (err) {
        if (err instanceof AnnictBudgetExhaustedError) {
          if (!budgetExhaustedWarned) {
            budgetExhaustedWarned = true;
            console.warn(
              JSON.stringify({
                level: "warn",
                event: "danime_search_budget_exhausted",
                phase: context?.phase ?? "unknown",
                budget: MATCH_SUBREQUEST_BUDGET,
              }),
            );
          }
          return null;
        }
        if (
          isAnnictGraphQLError(err) &&
          (context?.phase === "secondPass" ||
            (titles.length === 1 && works.length > 1))
        ) {
          console.warn(
            JSON.stringify({
              level: "warn",
              event: "danime_title_search_failed",
              phase: context?.phase ?? "unknown",
              titleCount: titles.length,
              titleSample: titles
                .slice(0, 3)
                .map((t) => (t.length > 80 ? `${t.slice(0, 80)}…` : t)),
              annictStatus: err.status,
              error: err.message,
            }),
          );
          return [];
        }
        console.error(
          JSON.stringify({
            level: "error",
            event: "danime_match_failed",
            phase: context?.phase ?? "unknown",
            titleCount: titles.length,
            titleSample: titles
              .slice(0, 3)
              .map((t) => (t.length > 80 ? `${t.slice(0, 80)}…` : t)),
            retries: retries - retriesBefore,
            annictStatus: err instanceof AnnictApiError ? err.status : null,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
        throw err;
      }
    };
    const { results, stats } = await matchDanimeWorks(
      searcher,
      works,
      registeredWorkIds,
      { localSearch },
    );
    const statsWithRetries = { ...stats, retries };
    console.log(
      JSON.stringify({
        level: "info",
        event: "danime_match",
        inputWorks: works.length,
        ...statsWithRetries,
      }),
    );
    return c.json({ results, stats: statsWithRetries }, 200);
  })
  .route("/danime", danimeEpisodeJobs);

export { importRoute };
