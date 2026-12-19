import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { parseAllowedOrigins, resolveAllowedOrigin } from "./cors";
import { securityHeaders } from "./securityHeaders";
import {
  isAnnictStubAllowed,
  setAnnictStubAllowed,
} from "./lib/annict/client/stub";
import type { Env } from "./db/client";
import { registerOpenApiDocs } from "./lib/openapi";
import { handleError, type ObservabilityBindings } from "./observability";
import { achievements } from "./features/achievements";
import { analysis } from "./features/analysis";
import { annict } from "./features/annict";
import { appRequirements } from "./features/app-requirements";
import { announcements } from "./features/announcements";
import { common } from "./features/common";
import { episodeRecords, workEpisodes } from "./features/episode-records";
import { workRatings } from "./features/work-ratings";
import { favorites } from "./features/favorites";
import { feed } from "./features/feed";
import { exchangeRecords } from "./features/exchange-records";
import { friendRequests } from "./features/friend-requests";
import { friendThanks } from "./features/friend-thanks";
import { friends } from "./features/friends";
import { socialLinks } from "./features/social-links";
import { health } from "./features/health";
import { fonts } from "./features/fonts";
import { images } from "./features/images";
import { importRoute } from "./features/import";
import { avatar, me, meishiAssets } from "./features/me";
import { meishiCardsRoute, meishiDefaultRoute } from "./features/meishi-cards";
import {
  notificationSettingsRoute,
  pushTokensRoute,
} from "./features/notifications";
import type { PushBindings } from "./features/notifications/dispatch";
import { publicTierListsRoute } from "./features/public-tier-lists";
import { share } from "./features/share";
import { credits } from "./features/credits";
import { tierListsRoute } from "./features/tier-lists";
import { user } from "./features/user";
import { usersRoute } from "./features/users";
import { demoSignIn } from "./features/demo-sign-in";
import { feedbackRoute } from "./features/feedback";
import { publicUsersRoute } from "./features/users/public";
import { watchHistory } from "./features/watch-history";
import { workListsRoute } from "./features/work-lists";
import { seasonBestsRoute } from "./features/season-bests";
import { publicWorkListsRoute } from "./features/work-lists/public";
import { works } from "./features/works";
import { publicWorks } from "./features/works/public";

export type AppBindings = Env &
  ObservabilityBindings &
  PushBindings & {
    ALLOWED_ORIGINS?: string;
    COMMIT_SHA?: string;
    ENVIRONMENT?: string;
    AVATARS: R2Bucket;
    AI: Ai;
    MAL_CLIENT_ID?: string;
    ANNICT_SHARED_READ_TOKEN?: string;
    MIN_APP_VERSION?: string;
  };

const app = new OpenAPIHono<{ Bindings: AppBindings }>();

app.use("*", requestId());

app.use("*", (c, next) => {
  setAnnictStubAllowed(isAnnictStubAllowed(c.env));
  return next();
});

// CORS のプリフライト応答（cors が next を呼ばずに返す）にも付くよう cors より先に置く。
app.use("*", securityHeaders());

app.use("*", (c, next) => {
  const allowedOrigins = parseAllowedOrigins(c.env.ALLOWED_ORIGINS);

  return cors({
    origin: (origin) => resolveAllowedOrigin(origin, allowedOrigins),
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Authorization",
      "Content-Type",
      "X-Annict-Token",
      "X-Request-Id",
    ],
    exposeHeaders: ["X-Request-Id", "Retry-After"],
  })(c, next);
});

app.notFound((c) => c.json({ error: "Not found", code: "not_found" }, 404));

app.onError(handleError);

const publicRoutes = new OpenAPIHono<{ Bindings: AppBindings }>()
  .route("/health", health)
  .route("/app", appRequirements)
  .route("/announcements", announcements)
  .route("/share", share)
  .route("/fonts", fonts)
  .route("/images", images)
  .route("/auth", demoSignIn)
  .route("/me", avatar)
  .route("/me", meishiAssets)
  .route("/user", user)
  .route("/public/works", publicWorks);

const authenticatedRoutes = new OpenAPIHono<{ Bindings: AppBindings }>()
  .route("/me", me)
  .route("/me/meishi-cards", meishiCardsRoute)
  .route("/me/meishi-default", meishiDefaultRoute)
  .route("/me/annict", annict)
  .route("/me/import", importRoute)
  .route("/me/watch-histories", watchHistory)
  .route("/me/episode-records", episodeRecords)
  .route("/me/achievements", achievements)
  .route("/me/work-ratings", workRatings)
  .route("/me/analysis", analysis)
  .route("/works", works)
  .route("/works", workEpisodes)
  .route("/me/favorites", favorites)
  .route("/me/friends", friends)
  .route("/me/exchange-records", exchangeRecords)
  .route("/me/social-links", socialLinks)
  .route("/me/friend-requests", friendRequests)
  .route("/me/friend-thanks", friendThanks)
  .route("/me/feed", feed)
  .route("/me/push-tokens", pushTokensRoute)
  .route("/me/notification-settings", notificationSettingsRoute)
  .route("/me/tier-lists", tierListsRoute)
  .route("/me/work-lists", workListsRoute)
  .route("/me/season-bests", seasonBestsRoute)
  .route("/work-lists", publicWorkListsRoute)
  .route("/tier-lists", publicTierListsRoute)
  .route("/users", usersRoute)
  .route("/users", common)
  .route("/users", publicUsersRoute)
  .route("/feedback", feedbackRoute)
  .route("/credits", credits);

const routes = app.route("/", publicRoutes).route("/", authenticatedRoutes);

registerOpenApiDocs(app);

export type AppType = typeof routes;
export { routes };

// Hono CLI（`hono request` など）は src/app.ts の default export を読む。
// index.ts の default は Sentry で包んだハンドラで、Hono アプリとして読めない。
export default app;
