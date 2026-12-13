import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  friendsRepository,
  FriendNotFoundError,
  FRIEND_UPDATES_LIMIT,
} from "./repository";
import { listCardSnapshotKeysBetween } from "../exchange-records/repository";
import {
  issueOfflineExchangeToken,
  issueQrExchangeToken,
  OFFLINE_EXCHANGE_TOKEN_TTL_SEC,
  verifyOfflineExchangeToken,
  verifyQrExchangeToken,
} from "./qrExchangeToken";
import { UserBlockedError } from "../users/repository";
import {
  publicMeishiSnapshotKey,
  publicMeishiSnapshotUrl,
} from "../me/service";
import {
  addFriendRoute,
  getFriendNoteRoute,
  getFriendUpdatesRoute,
  getFriendsRoute,
  getQrTokenRoute,
  putFriendNoteRoute,
  removeFriendRoute,
} from "./schema";
import type { FriendUpdateType } from "./schema";
import { createDb } from "@api/db/client";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { createOpenApiApp } from "@api/lib/openapi";
import { captureServerEvent } from "@api/lib/posthog";
import { trackEventAttributes } from "@animeishi/observability";

function getBindings(c: Context): Omit<AuthEnv["Bindings"], "DB"> & {
  DB: D1Database;
  AVATARS: R2Bucket;
  QR_TOKEN_SECRET?: string;
} {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & {
    DB: D1Database;
    AVATARS: R2Bucket;
    QR_TOKEN_SECRET?: string;
  };
}

/** QR 交換トークン（オフライン用を含む）の HMAC 鍵。Clerk の鍵とは別に回せるよう専用にする。 */
function qrTokenSecret(c: Context): string {
  const secret = getBindings(c).QR_TOKEN_SECRET;
  if (!secret) throw new Error("QR_TOKEN_SECRET is not configured");
  return secret;
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const friends = app
  .openapi(getFriendsRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = friendsRepository(db, c.var.clerkUserId);
    const data = await repo.getMyFriends();
    const items = await Promise.all(
      data.map(async (item) => {
        const snapshot = await getBindings(c).AVATARS.head(
          publicMeishiSnapshotKey(item.friendId),
        );
        return {
          ...item,
          meishiSnapshotUrl: snapshot
            ? publicMeishiSnapshotUrl(
                c.req.url,
                item.friendId,
                snapshot.customMetadata?.version ??
                  snapshot.uploaded.toISOString(),
              )
            : null,
        };
      }),
    );
    return c.json(items, 200);
  })
  .openapi(getQrTokenRoute, async (c) => {
    const secret = qrTokenSecret(c);
    const { token, expiresAt } = await issueQrExchangeToken(
      secret,
      c.var.clerkUserId,
    );
    const offline = await issueOfflineExchangeToken(secret, c.var.clerkUserId);
    return c.json(
      {
        token,
        expiresAt,
        offlineToken: offline.token,
        offlineExpiresAt: offline.expiresAt,
      },
      200,
    );
  })
  .openapi(addFriendRoute, async (c) => {
    const { friendId, qrToken, offlineToken, scannedAt } = c.req.valid("json");
    if (friendId === c.var.clerkUserId) {
      return c.json(
        { error: "Cannot add yourself as a friend", code: "cannot_add_self" },
        400,
      );
    }
    const secret = qrTokenSecret(c);
    const exchangeToken = (await verifyQrExchangeToken(
      secret,
      friendId,
      qrToken,
    ))
      ? "qr"
      : (await verifyOfflineExchangeToken(secret, friendId, offlineToken))
        ? "offline"
        : null;
    if (!exchangeToken) {
      return c.json(
        {
          error: "The QR token is invalid or expired",
          code: "qr_exchange_required" as const,
        },
        403,
      );
    }

    const nowMs = Date.now();
    const scannedMs = scannedAt ? Date.parse(scannedAt) : NaN;
    const metAt =
      Number.isFinite(scannedMs) &&
      scannedMs <= nowMs &&
      nowMs - scannedMs <= OFFLINE_EXCHANGE_TOKEN_TTL_SEC * 1000
        ? new Date(scannedMs)
        : undefined;

    const db = createDb(getBindings(c).DB);
    const repo = friendsRepository(
      db,
      c.var.clerkUserId,
      getBindings(c).AVATARS,
    );

    try {
      const result = await repo.addFriend(friendId, metAt);
      for (const userId of [c.var.clerkUserId, friendId]) {
        captureServerEvent(
          c,
          "exchange_complete",
          userId,
          trackEventAttributes({
            token: exchangeToken,
          }),
        );
      }
      return c.json(result, 201);
    } catch (e) {
      if (e instanceof FriendNotFoundError) {
        return c.json({ error: "User not found", code: "user_not_found" }, 404);
      }
      if (e instanceof UserBlockedError) {
        return c.json(
          {
            error: "Cannot add this user as a friend",
            code: "friend_add_not_allowed" as const,
          },
          403,
        );
      }
      throw e;
    }
  })
  .openapi(getFriendNoteRoute, async (c) => {
    const { friendId } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = friendsRepository(db, c.var.clerkUserId);
    try {
      const note = await repo.getFriendNote(friendId);
      return c.json(
        {
          body: note?.body ?? null,
          updatedAt: note?.updatedAt.toISOString() ?? null,
        },
        200,
      );
    } catch (e) {
      if (e instanceof FriendNotFoundError) {
        return c.json({ error: "Not friends", code: "not_friends" }, 404);
      }
      throw e;
    }
  })
  .openapi(putFriendNoteRoute, async (c) => {
    const { friendId } = c.req.valid("param");
    const { body } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = friendsRepository(db, c.var.clerkUserId);
    try {
      const note = await repo.putFriendNote(friendId, body);
      return c.json(
        {
          body: note?.body ?? null,
          updatedAt: note?.updatedAt.toISOString() ?? null,
        },
        200,
      );
    } catch (e) {
      if (e instanceof FriendNotFoundError) {
        return c.json({ error: "Not friends", code: "not_friends" }, 404);
      }
      throw e;
    }
  })
  .openapi(getFriendUpdatesRoute, async (c) => {
    const { friendId } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = friendsRepository(db, c.var.clerkUserId);

    type UpdateItem = {
      id: number | null;
      type: FriendUpdateType;
      createdAt: string;
      work: {
        annictWorkId: number;
        title: string;
        titleEn: string | null;
        hostedImageUrl: string | null;
      } | null;
      meta: Record<string, unknown> | null;
    };

    try {
      const { friendIsPublic, items } = await repo.getFriendUpdates(friendId);
      const updates: UpdateItem[] = items.map((row) => ({
        id: row.id,
        type: row.type,
        createdAt: row.createdAt.toISOString(),
        work: row.work
          ? {
              ...row.work,
              hostedImageUrl: workImageUrl(c.req.url, row.work.annictWorkId),
            }
          : null,
        meta: row.meta
          ? (JSON.parse(row.meta) as Record<string, unknown>)
          : null,
      }));

      if (friendIsPublic) {
        const snapshot = await getBindings(c).AVATARS.head(
          publicMeishiSnapshotKey(friendId),
        );
        if (snapshot) {
          updates.push({
            id: null,
            type: "meishi_updated",
            createdAt: snapshot.uploaded.toISOString(),
            work: null,
            meta: null,
          });
        }
        updates.sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
        );
        updates.splice(FRIEND_UPDATES_LIMIT);
      }
      return c.json({ items: updates }, 200);
    } catch (e) {
      if (e instanceof FriendNotFoundError) {
        return c.json({ error: "Not friends", code: "not_friends" }, 404);
      }
      throw e;
    }
  })
  .openapi(removeFriendRoute, async (c) => {
    const { friendId } = c.req.valid("param");

    const db = createDb(getBindings(c).DB);
    const repo = friendsRepository(db, c.var.clerkUserId);
    const snapshotKeys = await listCardSnapshotKeysBetween(
      db,
      c.var.clerkUserId,
      friendId,
    );
    if (snapshotKeys.length > 0) {
      await getBindings(c).AVATARS.delete(snapshotKeys);
    }
    await repo.removeFriend(friendId);
    return c.json({ success: true }, 200);
  });

export { friends };
