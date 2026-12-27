import type { Context } from "hono";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { usersRepository } from "./repository";
import type { PublicUserSummary } from "./repository";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { likeUserRoute, listPublicUsersRoute, unlikeUserRoute } from "./schema";
import {
  publicMeishiSnapshotKey,
  publicMeishiSnapshotUrl,
} from "../me/service";

function getBindings(c: Context): AuthEnv["Bindings"] & { AVATARS: R2Bucket } {
  return c.env as AuthEnv["Bindings"] & { AVATARS: R2Bucket };
}

const LIST_LIMIT_DEFAULT = 20;
const LIST_LIMIT_MAX = 50;

function listItemResponse(item: PublicUserSummary) {
  return {
    id: item.id,
    username: item.username,
    profileImageUrl: item.profileImageUrl,
    bio: item.bio,
    favoriteQuote: item.favoriteQuote,
    genres: item.genres,
    likeCount: item.likeCount,
    likedByMe: item.likedByMe,
    createdAt: item.createdAt.toISOString(),
  };
}

const app = createOpenApiApp<AuthVariables>();
const publicUsersRoute = app
  .openapi(listPublicUsersRoute, async (c) => {
    const { sort = "likes", cursor, limit } = c.req.valid("query");
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    const [{ items, hasMore }, totalCount] = await Promise.all([
      repo.getPublicUsers({
        sort,
        cursor,
        limit: Math.min(Number(limit ?? LIST_LIMIT_DEFAULT), LIST_LIMIT_MAX),
      }),
      repo.countPublicUsers(),
    ]);
    const lastItem = items[items.length - 1];
    const nextCursor =
      hasMore && lastItem
        ? `${sort === "likes" ? lastItem.likeCount : Math.floor(lastItem.createdAt.getTime() / 1000)}_${lastItem.id}`
        : null;
    const responseItems = await Promise.all(
      items.map(async (item) => {
        const snapshot = item.meishiPublic
          ? await getBindings(c).AVATARS.head(publicMeishiSnapshotKey(item.id))
          : null;
        return {
          ...listItemResponse(item),
          meishiSnapshotUrl: snapshot
            ? publicMeishiSnapshotUrl(
                c.req.url,
                item.id,
                snapshot.customMetadata?.version ??
                  snapshot.uploaded.toISOString(),
              )
            : null,
        };
      }),
    );
    return c.json({ items: responseItems, nextCursor, totalCount }, 200);
  })
  .openapi(likeUserRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    if (id === c.var.clerkUserId) {
      return c.json(
        {
          error: "Cannot like your own profile",
          code: "cannot_like_own_profile",
        },
        400,
      );
    }
    const target = await repo.findPublicUser(id);
    if (!target)
      return c.json({ error: "User not found", code: "user_not_found" }, 404);
    await repo.likeUser(id);
    const likeCount = await repo.countUserLikes(id);
    return c.json({ likeCount, likedByMe: true }, 200);
  })
  .openapi(unlikeUserRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    const target = await repo.findPublicUser(id);
    if (!target)
      return c.json({ error: "User not found", code: "user_not_found" }, 404);
    await repo.unlikeUser(id);
    const likeCount = await repo.countUserLikes(id);
    return c.json({ likeCount, likedByMe: false }, 200);
  });

export { publicUsersRoute };
