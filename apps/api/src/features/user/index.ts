import { createDb } from "@api/db/client";
import {
  findUserByHandle,
  findUserById,
  findUserGenres,
  usersRepository,
} from "../users/repository";
import { findNowWatching, findUserWatchSummary } from "./repository";
import {
  buildOgpHtml,
  buildWebProfileUrl,
  notFoundHtml,
  nowWatchingResponse,
} from "./service";
import { optionalAuth } from "@api/middleware/auth";
import { socialLinksRepository } from "../social-links/repository";
import type { Env } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { getPublicUserByHandleRoute, getPublicUserRoute } from "./schema";
import {
  publicMeishiSnapshotKey,
  publicMeishiSnapshotUrl,
} from "../me/service";
import type { Context } from "hono";
import {
  profileVisibilityOf,
  sectionAccess,
  viewerRelationTo,
  type ProfileVisibility,
  type ViewerRelation,
} from "../users/visibility";
import { issueMeishiViewToken } from "../friends/qrExchangeToken";
import { earnedAchievementsOf } from "../achievements/earned";

type UserRouteEnv = {
  Bindings: Env & { DB: D1Database; AVATARS: R2Bucket } & {
    CLERK_SECRET_KEY?: string;
    CLERK_PUBLISHABLE_KEY?: string;
    PUBLIC_WEB_URL?: string;
    QR_TOKEN_SECRET?: string;
  };
  Variables: {
    clerkUserId?: string;
  };
};

async function respondPublicProfile(c: Context<UserRouteEnv>, uid: string) {
  const db = createDb(c.env.DB);
  const wantsHtml = (c.req.header("Accept") ?? "").includes("text/html");
  c.header("Vary", "Accept");

  const viewerId = c.get("clerkUserId");
  if (viewerId && viewerId !== uid) {
    const blocked = await usersRepository(db, viewerId).isBlockedWith(uid);
    if (blocked) {
      if (wantsHtml) {
        return c.html(notFoundHtml(), 404);
      }
      return c.json({ error: "User not found", code: "user_not_found" }, 404);
    }
  }

  const profile = await findUserById(db, uid);
  const relation = profile
    ? await viewerRelationTo(db, viewerId, uid)
    : "other";
  const visibility = profile ? profileVisibilityOf(profile) : null;

  if (
    !profile ||
    !visibility ||
    sectionAccess(visibility.basic, relation) !== "visible"
  ) {
    if (wantsHtml) {
      return c.html(notFoundHtml(), 404);
    }
    return c.json({ error: "User not found", code: "user_not_found" }, 404);
  }

  const sections = sectionsFor(visibility, relation);
  const canSee = (section: keyof typeof sections) =>
    sections[section] === "visible";

  const genreList = await findUserGenres(db, uid);
  const summary = await findUserWatchSummary(db, uid);
  const watchSummary = canSee("watchHistory")
    ? {
        watchedCount: summary.watchedCount,
        watchingCount: summary.watchingCount,
        wannaWatchCount: summary.wannaWatchCount,
        syncedAt: summary.watchSyncedAt,
      }
    : null;
  const favorites = canSee("oshi")
    ? { count: summary.favoriteCount, titles: summary.favoriteTitles }
    : null;
  const meishiSnapshotUrl = canSee("meishi")
    ? await meishiSnapshotUrlFor(
        c,
        uid,
        relation === "self"
          ? "owner"
          : visibility.meishi === "public"
            ? "public"
            : "friends",
      )
    : null;

  if (wantsHtml) {
    const webProfileUrl = buildWebProfileUrl(
      c.env.PUBLIC_WEB_URL,
      c.req.url,
      profile.id,
      profile.handle,
    );
    const html = buildOgpHtml(
      profile,
      genreList,
      // OGP は 0 件・空の項目を出さないので、見られない部分を 0・空にして渡す
      {
        watchedCount: watchSummary?.watchedCount ?? 0,
        watchingCount: watchSummary?.watchingCount ?? 0,
        wannaWatchCount: watchSummary?.wannaWatchCount ?? 0,
        favoriteCount: favorites?.count ?? 0,
        favoriteTitles: favorites?.titles ?? [],
        syncedAt: latestOf(
          watchSummary?.syncedAt,
          favorites ? summary.favoriteSyncedAt : null,
        ),
      },
      webProfileUrl,
      meishiSnapshotUrl,
    );
    return c.html(html, 200, {
      // 閲覧者との関係で中身が変わる。端末内で別アカウントに切り替えたときに前の内容を出さない
      "Cache-Control": "no-store",
    });
  }

  const nowWatching = canSee("watchHistory")
    ? await findNowWatching(db, uid)
    : null;
  const achievements = canSee("achievements")
    ? await earnedAchievementsOf(db, uid)
    : null;
  const socialLinks = await socialLinksRepository(db).list(uid, viewerId);
  c.header("Cache-Control", "private, no-store");

  return c.json(
    {
      id: profile.id,
      username: profile.username,
      handle: profile.handle,
      bio: profile.bio,
      favoriteQuote: profile.favoriteQuote,
      profileImageUrl: profile.profileImageUrl,
      meishiSnapshotUrl,
      genres: genreList,
      socialLinks,
      sections,
      watchSummary: watchSummary
        ? {
            ...watchSummary,
            syncedAt: watchSummary.syncedAt?.toISOString() ?? null,
          }
        : null,
      nowWatching: nowWatching
        ? nowWatchingResponse(nowWatching, c.req.url)
        : null,
      favorites,
      achievements,
    },
    200,
  );
}

function sectionsFor(visibility: ProfileVisibility, relation: ViewerRelation) {
  return {
    meishi: sectionAccess(visibility.meishi, relation),
    achievements: sectionAccess(visibility.achievements, relation),
    watchHistory: sectionAccess(visibility.watchHistory, relation),
    oshi: sectionAccess(visibility.oshi, relation),
  };
}

function latestOf(...dates: (Date | null | undefined)[]): Date | null {
  const times = dates.filter((d): d is Date => !!d).map((d) => d.getTime());
  return times.length > 0 ? new Date(Math.max(...times)) : null;
}

async function meishiSnapshotUrlFor(
  c: Context<UserRouteEnv>,
  uid: string,
  viewer: "public" | "friends" | "owner",
): Promise<string | null> {
  const snapshot = await c.env.AVATARS.head(publicMeishiSnapshotKey(uid));
  if (!snapshot) return null;
  const url = new URL(
    publicMeishiSnapshotUrl(
      c.req.url,
      uid,
      snapshot.customMetadata?.version ?? snapshot.uploaded.toISOString(),
    ),
  );
  if (viewer !== "public") {
    const secret = c.env.QR_TOKEN_SECRET;
    if (!secret) return null;
    url.searchParams.set("t", await issueMeishiViewToken(secret, uid, viewer));
  }
  return url.toString();
}

const app = createOpenApiApp<UserRouteEnv>();
app.use("*", optionalAuth);
const user = app
  .openapi(getPublicUserByHandleRoute, async (c) => {
    const { handle } = c.req.valid("param");
    const db = createDb(c.env.DB);
    const profile = await findUserByHandle(db, handle);
    if (!profile) {
      const wantsHtml = (c.req.header("Accept") ?? "").includes("text/html");
      if (wantsHtml) return c.html(notFoundHtml(), 404);
      return c.json({ error: "User not found", code: "user_not_found" }, 404);
    }
    return respondPublicProfile(c, profile.id);
  })
  .openapi(getPublicUserRoute, async (c) => {
    const { uid } = c.req.valid("param");
    return respondPublicProfile(c, uid);
  });

export { user };
