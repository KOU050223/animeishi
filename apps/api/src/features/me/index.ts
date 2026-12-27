import { verifyMeishiViewToken } from "../friends/qrExchangeToken";
import { AVATAR_PATH_PREFIX, validateHandle } from "@animeishi/shared";
import { Hono } from "hono";
import type { Context } from "hono";
import {
  deleteMeRoute,
  deleteMeishiSnapshotRoute,
  getBlocksRoute,
  getDeletionSummaryRoute,
  getHandleAvailabilityRoute,
  getProfileRoute,
  postDeletionFeedbackRoute,
  updateProfileRoute,
  updateVisibilityRoute,
  uploadAvatarRoute,
  uploadMeishiAssetRoute,
  uploadMeishiSnapshotRoute,
} from "./schema";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  usersRepository,
  findUserById,
  recordAnonymousDeletionFeedback,
  DeletedUserError,
  HandleTakenError,
} from "../users/repository";
import { listCardSnapshotKeysForUserDeletion } from "../exchange-records/repository";
import { EXCHANGE_CARD_SNAPSHOT_KEY_PREFIX } from "../exchange-records/cardSnapshot";
import { findNowWatching } from "../user/repository";
import { nowWatchingResponse } from "../user/service";
import { createDb, type DrizzleDb } from "@api/db/client";
import { isClerkAPIResponseError } from "@clerk/backend/errors";
import { captureApiError } from "@api/observability";
import { createOpenApiApp } from "@api/lib/openapi";
import { readBodyWithLimit } from "@api/lib/http";
import {
  ALLOWED_AVATAR_TYPES,
  avatarKeyFromUrl,
  MAX_AVATAR_BYTES,
  MEISHI_ASSET_MAX_BYTES,
  MEISHI_ASSET_MAX_PER_USER,
  isPngData,
  PUBLIC_MEISHI_SNAPSHOT_MAX_BYTES,
  publicMeishiSnapshotKey,
  publicMeishiSnapshotUrl,
  MEISHI_ASSET_PATH_PREFIX,
  meishiAssetKeyFromUrl,
  r2ImageResponse,
} from "./service";

type MeBindings = AuthEnv["Bindings"] & {
  AVATARS: R2Bucket;
};

function getBindings(c: Context): MeBindings {
  return c.env as MeBindings;
}

async function deleteUserR2Assets(
  bucket: R2Bucket,
  userId: string,
  extraKeys: readonly string[],
  onError: (err: unknown) => void,
): Promise<void> {
  for (const prefix of [
    `avatars/${userId}/`,
    `meishi-assets/${userId}/`,
    `${EXCHANGE_CARD_SNAPSHOT_KEY_PREFIX}${userId}/`,
  ]) {
    try {
      let cursor: string | undefined;
      do {
        const listed = await bucket.list({
          prefix,
          ...(cursor ? { cursor } : {}),
        });
        if (listed.objects.length > 0) {
          await bucket.delete(listed.objects.map((o) => o.key));
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
    } catch (err) {
      onError(err);
      throw err;
    }
  }

  if (extraKeys.length > 0) {
    try {
      await bucket.delete([...extraKeys]);
    } catch (err) {
      onError(err);
      throw err;
    }
  }
}

async function deleteClerkUserIdempotently(
  deleteClerkUser: (userId: string) => Promise<unknown>,
  userId: string,
): Promise<void> {
  try {
    await deleteClerkUser(userId);
  } catch (err) {
    if (!(isClerkAPIResponseError(err) && err.status === 404)) {
      throw err;
    }
  }
}

async function deleteAccountInOrder(params: {
  db: DrizzleDb;
  bucket: R2Bucket;
  userId: string;
  deleteClerkUser: (userId: string) => Promise<unknown>;
  onR2Error: (err: unknown) => void;
}): Promise<void> {
  const { db, bucket, userId, deleteClerkUser, onR2Error } = params;
  const snapshotKeys = await listCardSnapshotKeysForUserDeletion(db, userId);

  const orderedSteps = [
    async function deleteR2AssetsBeforeD1() {
      await deleteUserR2Assets(bucket, userId, snapshotKeys, onR2Error);
    },
    async function deleteD1DataAndWriteTombstone() {
      await usersRepository(db, userId).deleteMyAccount();
    },
    async function deleteClerkAccountLast() {
      await deleteClerkUserIdempotently(deleteClerkUser, userId);
    },
  ] as const;

  for (const runStep of orderedSteps) {
    await runStep();
  }
}

const app = createOpenApiApp<AuthVariables>();
const me = app
  .openapi(deleteMeishiSnapshotRoute, async (c) => {
    await getBindings(c).AVATARS.delete(
      publicMeishiSnapshotKey(c.var.clerkUserId),
    );
    return c.body(null, 204);
  })
  .openapi(uploadMeishiSnapshotRoute, async (c) => {
    if (c.req.header("content-type")?.split(";")[0] !== "image/png") {
      return c.json(
        {
          error: "Only PNG images are supported",
          code: "invalid_image_format",
        },
        400,
      );
    }
    const declaredLength = Number(c.req.header("content-length") ?? 0);
    if (declaredLength > PUBLIC_MEISHI_SNAPSHOT_MAX_BYTES) {
      return c.json(
        { error: "Invalid image size (up to 5MB)", code: "invalid_image_size" },
        400,
      );
    }
    const read = await readBodyWithLimit(
      c.req.raw.body,
      PUBLIC_MEISHI_SNAPSHOT_MAX_BYTES,
    );
    if (!read.ok || read.data.byteLength === 0) {
      return c.json(
        { error: "Invalid image size (up to 5MB)", code: "invalid_image_size" },
        400,
      );
    }
    const body = read.data;
    if (!isPngData(body)) {
      return c.json(
        {
          error: "Only PNG images are supported",
          code: "invalid_image_format",
        },
        400,
      );
    }
    const version = crypto.randomUUID();
    await getBindings(c).AVATARS.put(
      publicMeishiSnapshotKey(c.var.clerkUserId),
      body,
      {
        httpMetadata: { contentType: "image/png" },
        customMetadata: { version },
      },
    );
    return c.json(
      { url: publicMeishiSnapshotUrl(c.req.url, c.var.clerkUserId, version) },
      201,
    );
  })
  .openapi(getProfileRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    const profile = await repo.getMyProfile();

    if (!profile) {
      return c.json(
        { error: "Profile not found", code: "profile_not_found" },
        404,
      );
    }

    const nowWatching = await findNowWatching(db, c.var.clerkUserId);

    return c.json(
      {
        ...profile,
        nowWatching: nowWatching
          ? nowWatchingResponse(nowWatching, c.req.url)
          : null,
      },
      200,
    );
  })
  .openapi(getHandleAvailabilityRoute, async (c) => {
    const { handle } = c.req.valid("query");
    const validation = validateHandle(handle);
    if (!validation.ok) {
      return c.json({ available: false, reason: validation.code }, 200);
    }
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    const taken = await repo.isHandleTaken(handle);
    return c.json(
      { available: !taken, reason: taken ? ("handle_taken" as const) : null },
      200,
    );
  })
  .openapi(updateProfileRoute, async (c) => {
    const data = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);

    const existing = await repo.getMyProfile();

    let profile;
    try {
      profile = await repo.upsertMyProfile({
        username: data.username ?? existing?.username ?? c.var.clerkUserId,
        handle: data.handle,
        bio: data.bio !== undefined ? data.bio : (existing?.bio ?? null),
        favoriteQuote:
          data.favoriteQuote !== undefined
            ? data.favoriteQuote
            : (existing?.favoriteQuote ?? null),
        profileImageUrl: existing?.profileImageUrl ?? null,
      });
    } catch (e) {
      if (e instanceof HandleTakenError) {
        return c.json(
          { error: "Handle is already taken", code: "handle_taken" },
          409,
        );
      }
      throw e;
    }

    if (data.selectedGenres !== undefined) {
      await repo.setMyGenres(data.selectedGenres);
    }

    return c.json(profile, 200);
  })
  .openapi(updateVisibilityRoute, async (c) => {
    const visibility = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    const profile = await repo.setMyProfileVisibility(visibility);
    return c.json(profile, 200);
  })
  .openapi(getBlocksRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = usersRepository(db, c.var.clerkUserId);
    const blocked = await repo.getMyBlocks();
    return c.json(blocked, 200);
  })
  .openapi(uploadAvatarRoute, async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    const mimeType = contentType.split(";")[0]?.trim() ?? "";
    const ext = ALLOWED_AVATAR_TYPES[mimeType];
    if (!ext) {
      return c.json(
        {
          error: "Unsupported image format (webp/jpeg/png only)",
          code: "invalid_image_format",
        },
        400,
      );
    }

    const body = await c.req.arrayBuffer();
    if (body.byteLength === 0) {
      return c.json(
        { error: "Image data is empty", code: "empty_image_data" },
        400,
      );
    }
    if (body.byteLength > MAX_AVATAR_BYTES) {
      return c.json(
        { error: "Image is too large (up to 5MB)", code: "image_too_large" },
        400,
      );
    }

    const userId = c.var.clerkUserId;
    const key = `avatars/${userId}/${Date.now()}.${ext}`;

    const bindings = getBindings(c);
    await bindings.AVATARS.put(key, body, {
      httpMetadata: { contentType: mimeType },
    });

    const avatarUrl = new URL(c.req.url);
    avatarUrl.pathname = `${AVATAR_PATH_PREFIX}${key}`;
    avatarUrl.search = "";

    const db = createDb(bindings.DB);
    const repo = usersRepository(db, userId);
    const existing = await repo.getMyProfile();
    const previousKey = avatarKeyFromUrl(existing?.profileImageUrl);

    const profile = await repo
      .upsertMyProfile({
        username: existing?.username ?? userId,
        bio: existing?.bio ?? null,
        favoriteQuote: existing?.favoriteQuote ?? null,
        profileImageUrl: avatarUrl.toString(),
      })
      .catch(async (err) => {
        if (err instanceof DeletedUserError) {
          try {
            await bindings.AVATARS.delete(key);
          } catch {}
        }
        throw err;
      });

    if (previousKey && previousKey !== key) {
      await bindings.AVATARS.delete(previousKey);
    }

    return c.json(profile, 200);
  })
  .openapi(uploadMeishiAssetRoute, async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    const mimeType = contentType.split(";")[0]?.trim() ?? "";
    const ext = ALLOWED_AVATAR_TYPES[mimeType];
    if (!ext) {
      return c.json(
        {
          error: "Unsupported image format (webp/jpeg/png only)",
          code: "invalid_image_format",
        },
        400,
      );
    }

    const body = await c.req.arrayBuffer();
    if (body.byteLength === 0) {
      return c.json(
        { error: "Image data is empty", code: "empty_image_data" },
        400,
      );
    }
    if (body.byteLength > MEISHI_ASSET_MAX_BYTES) {
      return c.json(
        { error: "Image is too large (up to 500KB)", code: "image_too_large" },
        400,
      );
    }

    const userId = c.var.clerkUserId;
    const bindings = getBindings(c);

    const listed = await bindings.AVATARS.list({
      prefix: `meishi-assets/${userId}/`,
      limit: MEISHI_ASSET_MAX_PER_USER + 1,
    });
    if (
      listed.objects.filter(
        (object) => object.key !== publicMeishiSnapshotKey(userId),
      ).length >= MEISHI_ASSET_MAX_PER_USER
    ) {
      return c.json(
        {
          error: `Meishi asset upload limit reached (${MEISHI_ASSET_MAX_PER_USER} per user)`,
          code: "meishi_asset_limit",
        },
        400,
      );
    }

    const key = `meishi-assets/${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

    await bindings.AVATARS.put(key, body, {
      httpMetadata: { contentType: mimeType },
    });

    const url = new URL(c.req.url);
    url.pathname = `${MEISHI_ASSET_PATH_PREFIX}${key}`;
    url.search = "";

    return c.json({ url: url.toString() }, 201);
  })
  .openapi(getDeletionSummaryRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const summary = await usersRepository(
      db,
      c.var.clerkUserId,
    ).getMyDeletionSummary();
    return c.json(summary, 200);
  })
  .openapi(postDeletionFeedbackRoute, async (c) => {
    const data = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    await recordAnonymousDeletionFeedback(db, data);
    return c.body(null, 201);
  })
  .openapi(deleteMeRoute, async (c) => {
    const bindings = getBindings(c);
    const clerk = c.get("clerk");
    await deleteAccountInOrder({
      db: createDb(bindings.DB),
      bucket: bindings.AVATARS,
      userId: c.var.clerkUserId,
      deleteClerkUser: (id) => clerk.users.deleteUser(id),
      onR2Error: (err) => captureApiError(err, c),
    });
    return c.body(null, 204);
  });

const avatar = new Hono<{
  Bindings: { AVATARS: R2Bucket };
}>().get("/profile/avatar/*", async (c) => {
  const key = avatarKeyFromUrl(c.req.url);
  if (!key) {
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  const object = await c.env.AVATARS.get(key);
  if (!object) {
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  return r2ImageResponse(object);
});

const meishiAssets = new Hono<{
  Bindings: { AVATARS: R2Bucket; DB: D1Database; QR_TOKEN_SECRET?: string };
}>().get("/meishi-assets/*", async (c) => {
  const key = meishiAssetKeyFromUrl(c.req.url);
  if (!key) {
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }
  if (key.endsWith("/public-snapshot.png")) {
    const userId = key.slice(
      "meishi-assets/".length,
      -"/public-snapshot.png".length,
    );
    const user = await findUserById(createDb(c.env.DB), userId);
    const secret = c.env.QR_TOKEN_SECRET;
    const token = c.req.query("t");
    const viewable =
      user?.meishiVisibility === "public" ||
      (!!user &&
        !!secret &&
        ((user.meishiVisibility === "friends" &&
          (await verifyMeishiViewToken(secret, userId, token, "friends"))) ||
          (await verifyMeishiViewToken(secret, userId, token, "owner"))));
    if (!viewable)
      return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  const object = await c.env.AVATARS.get(key);
  if (!object) {
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  return r2ImageResponse(object);
});

export { me, avatar, meishiAssets };
