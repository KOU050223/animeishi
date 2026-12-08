import * as Sentry from "@sentry/cloudflare";
import { routes, type AppBindings } from "./app";
import { createDb } from "./db/client";
import { resolvePendingImageFallbacks } from "./lib/catalog/imageFallbackPending";
import { resolveMissingMalIds } from "./lib/providers/kitsu/titleSearch";
import { resolvePendingWorkGenres } from "./lib/catalog/workGenres";
import { buildSentryOptions, runCronJob } from "./observability";

export { routes } from "./app";
export type { AppType } from "./app";

// wrangler.toml の [[workflows]] class_name がこの名前付きエクスポートを参照する。
export { DanimeEpisodeImportWorkflow } from "./features/import/episodeImportWorkflow";

export default Sentry.withSentry((env) => buildSentryOptions(env), {
  fetch: routes.fetch,
  scheduled(_controller, env, ctx) {
    const db = createDb(env.DB as D1Database);
    ctx.waitUntil(
      (async () => {
        await runCronJob(env, "mal_id_search", () => resolveMissingMalIds(db));
        await runCronJob(env, "image_fallback", () =>
          resolvePendingImageFallbacks(db, undefined, {
            malClientId: env.MAL_CLIENT_ID,
          }),
        );
        await runCronJob(env, "genre_fetch", () =>
          resolvePendingWorkGenres(db, undefined, {
            malClientId: env.MAL_CLIENT_ID,
          }),
        );
      })(),
    );
  },
} satisfies ExportedHandler<AppBindings>);
