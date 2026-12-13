import * as Sentry from "@sentry/cloudflare";
import { routes, type AppBindings } from "./app";
import { createDb, type DrizzleDb } from "./db/client";
import { resolvePendingImageFallbacks } from "./lib/catalog/imageFallbackPending";
import { resolveMissingMalIds } from "./lib/providers/kitsu/titleSearch";
import { resolvePendingWorkGenres } from "./lib/catalog/workGenres";
import { buildSentryOptions, runCronJob } from "./observability";

export { routes } from "./app";
export type { AppType } from "./app";

// wrangler.toml の [[workflows]] class_name がこの名前付きエクスポートを参照する。
export { DanimeEpisodeImportWorkflow } from "./features/import/episodeImportWorkflow";

type CronStep = {
  readonly name: string;
  readonly run: () => Promise<unknown>;
};

async function runCatalogEnrichmentCron(
  env: AppBindings,
  db: DrizzleDb,
): Promise<void> {
  const fillMissingIds: CronStep = {
    name: "mal_id_search",
    run: () => resolveMissingMalIds(db),
  };
  const enrichUsingResolvedIds: readonly CronStep[] = [
    {
      name: "image_fallback",
      run: () =>
        resolvePendingImageFallbacks(db, undefined, {
          malClientId: env.MAL_CLIENT_ID,
        }),
    },
    {
      name: "genre_fetch",
      run: () =>
        resolvePendingWorkGenres(db, undefined, {
          malClientId: env.MAL_CLIENT_ID,
        }),
    },
  ];

  await runCronJob(env, fillMissingIds.name, fillMissingIds.run);
  for (const step of enrichUsingResolvedIds) {
    await runCronJob(env, step.name, step.run);
  }
}

export default Sentry.withSentry((env) => buildSentryOptions(env), {
  fetch: routes.fetch,
  scheduled(_controller, env, ctx) {
    const db = createDb(env.DB);
    ctx.waitUntil(runCatalogEnrichmentCron(env, db));
  },
} satisfies ExportedHandler<AppBindings>);
