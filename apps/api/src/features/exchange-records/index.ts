import type { Context } from "hono";
import { and, eq } from "drizzle-orm";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  ExchangeRecordNotFoundError,
  NotFriendError,
  exchangeRecordsRepository,
} from "./repository";
import { EXCHANGE_CARD_SNAPSHOT_KEY_PREFIX } from "./cardSnapshot";
import {
  createExchangeRecordRoute,
  deleteExchangeRecordRoute,
  exchangeCardSnapshotRoute,
  listExchangeRecordsRoute,
  updateExchangeRecordRoute,
} from "./schema";
import { createDb } from "@api/db/client";
import { exchangeRecords as exchangeRecordsTable } from "@api/db/schema";
import { createOpenApiApp } from "@api/lib/openapi";
import type { ExchangeRecord } from "@api/db/schema";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database; AVATARS: R2Bucket } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & {
    DB: D1Database;
    AVATARS: R2Bucket;
  };
}

function cardSnapshotUrl(requestUrl: string, recordId: number): string {
  const url = new URL(requestUrl);
  url.pathname = `/me/exchange-records/${recordId}/snapshot`;
  url.search = "";
  return url.toString();
}

function toJson(record: ExchangeRecord, requestUrl: string) {
  return {
    id: record.id,
    friendId: record.friendId,
    source: record.source,
    metAt: record.metAt.toISOString(),
    placeName: record.placeName,
    eventName: record.eventName,
    cardSnapshotUrl: record.cardSnapshotKey
      ? cardSnapshotUrl(requestUrl, record.id)
      : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);

const exchangeRecords = app
  .openapi(createExchangeRecordRoute, async (c) => {
    const { friendId, ...input } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = exchangeRecordsRepository(
      db,
      c.var.clerkUserId,
      getBindings(c).AVATARS,
    );
    try {
      const { record, created } = await repo.create(friendId, input);
      return c.json(toJson(record, c.req.url), created ? 201 : 200);
    } catch (e) {
      if (e instanceof NotFriendError) {
        return c.json({ error: "Not friends", code: "not_friends" }, 404);
      }
      throw e;
    }
  })
  .openapi(listExchangeRecordsRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const repo = exchangeRecordsRepository(db, c.var.clerkUserId);
    const rows = await repo.listMine();
    return c.json(
      rows.map((r) => toJson(r, c.req.url)),
      200,
    );
  })
  .openapi(updateExchangeRecordRoute, async (c) => {
    const { recordId } = c.req.valid("param");
    const input = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const repo = exchangeRecordsRepository(db, c.var.clerkUserId);
    try {
      const updated = await repo.update(recordId, input);
      return c.json(toJson(updated, c.req.url), 200);
    } catch (e) {
      if (e instanceof ExchangeRecordNotFoundError) {
        return c.json(
          {
            error: "Exchange record not found",
            code: "exchange_record_not_found",
          },
          404,
        );
      }
      throw e;
    }
  })
  .openapi(deleteExchangeRecordRoute, async (c) => {
    const { recordId } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const repo = exchangeRecordsRepository(db, c.var.clerkUserId);
    try {
      const snapshotKey = await repo.snapshotKeyForDelete(recordId);
      if (snapshotKey) {
        await getBindings(c).AVATARS.delete(snapshotKey);
      }
      await repo.remove(recordId);
      return c.json({ success: true }, 200);
    } catch (e) {
      if (e instanceof ExchangeRecordNotFoundError) {
        return c.json(
          {
            error: "Exchange record not found",
            code: "exchange_record_not_found",
          },
          404,
        );
      }
      throw e;
    }
  })
  .openapi(exchangeCardSnapshotRoute, async (c) => {
    const recordId = Number(c.req.valid("param").recordId);
    if (!Number.isInteger(recordId) || recordId <= 0) {
      return c.json({ error: "Not found", code: "not_found" }, 404);
    }
    const db = createDb(getBindings(c).DB);
    const record = await db.query.exchangeRecords.findFirst({
      where: and(
        eq(exchangeRecordsTable.id, recordId),
        eq(exchangeRecordsTable.ownerId, c.var.clerkUserId),
      ),
      columns: { cardSnapshotKey: true },
    });
    const key = record?.cardSnapshotKey;
    if (
      !key ||
      !key.startsWith(
        `${EXCHANGE_CARD_SNAPSHOT_KEY_PREFIX}${c.var.clerkUserId}/`,
      )
    ) {
      return c.json({ error: "Not found", code: "not_found" }, 404);
    }
    const object = await getBindings(c).AVATARS.get(key);
    if (!object) {
      return c.json({ error: "Not found", code: "not_found" }, 404);
    }
    // コピーはキーごとにイミュータブル（記録ごとに新キー）。本人専用なので
    // private キャッシュに留め、共有キャッシュへは載せない。クライアントは
    // Authorization ヘッダ付きで取るため Vary を付け、別ユーザーの
    // クレデンシャルではキャッシュが再利用されないようにする。
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("cache-control", "private, max-age=31536000, immutable");
    headers.set("vary", "Authorization");
    return new Response(object.body, { headers });
  });

export { exchangeRecords };
