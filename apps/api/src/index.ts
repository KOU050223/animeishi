import * as Sentry from "@sentry/cloudflare";
import { routes, type AppBindings } from "./app";
import { createDb, type DrizzleDb } from "./db/client";
import { resolvePendingImageFallbacks } from "./lib/catalog/imageFallbackPending";
import { resolveMissingMalIds } from "./lib/providers/kitsu/titleSearch";
import { resolvePendingWorkGenres } from "./lib/catalog/workGenres";
import { buildSentryOptions, runCronJob } from "./observability";
import { syncAnnictCredits } from "./features/credits/sync";
import { createExpoPushClient } from "./features/notifications/expoPush";
import {
  FRIEND_ACTIVITY_DIGEST_CRON,
  sendFriendActivityDigests,
} from "./features/notifications/digest";
import { checkPushReceipts } from "./features/notifications/receipts";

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

/**
 * 人物・団体 → 作品の逆引き用に Annict を巡回する（issue #551）。運営者の共用
 * トークン（read）で取る。未登録の環境では何もしない。
 */
async function runAnnictCreditsCron(
  env: AppBindings,
  db: DrizzleDb,
): Promise<void> {
  const token = env.ANNICT_SHARED_READ_TOKEN?.trim();
  if (!token) return;
  await runCronJob(env, "annict_credits", () => syncAnnictCredits(db, token));
}

export default Sentry.withSentry((env) => buildSentryOptions(env), {
  fetch: routes.fetch,
  scheduled(controller, env, ctx) {
    const db = createDb(env.DB);
    const push = createExpoPushClient({ accessToken: env.EXPO_ACCESS_TOKEN });
    if (controller.cron === FRIEND_ACTIVITY_DIGEST_CRON) {
      ctx.waitUntil(
        runCronJob(env, "friend_activity_digest", () =>
          sendFriendActivityDigests(db, push),
        ),
      );
      return;
    }
    // receipt の確認は Expo への問い合わせ 1 回だけなので、サブリクエストを
    // 使い切りうるカタログ補完より先に済ませる。
    ctx.waitUntil(
      runCronJob(env, "push_receipts", () => checkPushReceipts(db, push))
        .then(() => runCatalogEnrichmentCron(env, db))
        .then(() => runAnnictCreditsCron(env, db)),
    );
  },
} satisfies ExportedHandler<AppBindings>);
