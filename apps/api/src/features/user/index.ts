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

type UserRouteEnv = {
  Bindings: Env & { DB: D1Database; AVATARS: R2Bucket } & {
    CLERK_SECRET_KEY?: string;
    CLERK_PUBLISHABLE_KEY?: string;
    PUBLIC_WEB_URL?: string;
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

  if (!profile || !profile.isPublic) {
    if (wantsHtml) {
      return c.html(notFoundHtml(), 404);
    }
    return c.json({ error: "User not found", code: "user_not_found" }, 404);
  }

  const genreList = await findUserGenres(db, uid);
  const watchSummary = await findUserWatchSummary(db, uid);
  const snapshot = await c.env.AVATARS.head(publicMeishiSnapshotKey(uid));
  const meishiSnapshotUrl = snapshot
    ? publicMeishiSnapshotUrl(
        c.req.url,
        uid,
        snapshot.customMetadata?.version ?? snapshot.uploaded.toISOString(),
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
      watchSummary,
      webProfileUrl,
      meishiSnapshotUrl,
    );
    return c.html(html, 200, {
      "Cache-Control": "private, max-age=60",
    });
  }

  const nowWatching = await findNowWatching(db, uid);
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
      watchSummary,
      nowWatching: nowWatching
        ? nowWatchingResponse(nowWatching, c.req.url)
        : null,
    },
    200,
  );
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
