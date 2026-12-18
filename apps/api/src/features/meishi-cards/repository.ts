import { and, desc, eq, sql } from "drizzle-orm";
import { MEISHI_MAX_CARDS, type MeishiDocument } from "@animeishi/shared";
import type { DrizzleDb } from "@api/db/client";
import { meishiCards, users, type MeishiCardRow } from "@api/db/schema";
import { toUnixSeconds } from "@api/db/unixSeconds";

export type MeishiCardDto = {
  id: string;
  name: string;
  document: MeishiDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type SaveMeishiCardResult =
  | { status: "created"; card: MeishiCardDto }
  | { status: "updated"; card: MeishiCardDto }
  | { status: "conflict"; card: MeishiCardDto | null }
  | { status: "limit_exceeded" };

function toMeishiCardDto(row: MeishiCardRow): MeishiCardDto {
  return {
    id: row.id,
    name: row.name,
    document: JSON.parse(row.document) as MeishiDocument,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function findMeishiCard(
  db: DrizzleDb,
  userId: string,
  id: string,
): Promise<MeishiCardRow | undefined> {
  return db.query.meishiCards.findFirst({
    where: and(eq(meishiCards.userId, userId), eq(meishiCards.id, id)),
  });
}

export async function listMyMeishiCards(
  db: DrizzleDb,
  userId: string,
): Promise<{ cards: MeishiCardDto[]; defaultCardId: string | null }> {
  const [rows, userRows] = await db.batch([
    db
      .select()
      .from(meishiCards)
      .where(eq(meishiCards.userId, userId))
      .orderBy(desc(meishiCards.updatedAt), desc(meishiCards.id)),
    db
      .select({ defaultMeishiCardId: users.defaultMeishiCardId })
      .from(users)
      .where(eq(users.id, userId)),
  ]);

  const cards = rows.map(toMeishiCardDto);
  const rawDefaultId = userRows[0]?.defaultMeishiCardId ?? null;
  const defaultCardId =
    rawDefaultId && cards.some((card) => card.id === rawDefaultId)
      ? rawDefaultId
      : null;

  return { cards, defaultCardId };
}

export async function saveMyMeishiCard(
  db: DrizzleDb,
  userId: string,
  input: {
    id: string;
    name: string;
    document: MeishiDocument;
    baseRevision?: number | undefined;
  },
): Promise<SaveMeishiCardResult> {
  const documentJson = JSON.stringify(input.document);
  const nowMs = Date.now();

  if (input.baseRevision === undefined) {
    const inserted = await db.run(sql`
      INSERT INTO ${meishiCards} (
        user_id, id, name, document, revision, created_at, updated_at
      )
      SELECT
        ${userId}, ${input.id}, ${input.name}, ${documentJson}, 1, ${nowMs}, ${nowMs}
      WHERE NOT EXISTS (
        SELECT 1 FROM ${meishiCards}
        WHERE ${meishiCards.userId} = ${userId} AND ${meishiCards.id} = ${input.id}
      )
      AND (
        SELECT COUNT(*) FROM ${meishiCards}
        WHERE ${meishiCards.userId} = ${userId}
      ) < ${MEISHI_MAX_CARDS}
    `);

    if (inserted.meta.changes === 1) {
      const nowIso = new Date(nowMs).toISOString();
      return {
        status: "created",
        card: {
          id: input.id,
          name: input.name,
          document: input.document,
          revision: 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      };
    }

    const existing = await findMeishiCard(db, userId, input.id);
    if (existing) {
      return { status: "conflict", card: toMeishiCardDto(existing) };
    }
    return { status: "limit_exceeded" };
  }

  const updated = await db.run(sql`
    UPDATE ${meishiCards}
    SET
      name = ${input.name},
      document = ${documentJson},
      revision = revision + 1,
      updated_at = ${nowMs}
    WHERE ${meishiCards.userId} = ${userId}
      AND ${meishiCards.id} = ${input.id}
      AND ${meishiCards.revision} = ${input.baseRevision}
  `);

  if (updated.meta.changes === 1) {
    const row = await findMeishiCard(db, userId, input.id);
    if (row) {
      return { status: "updated", card: toMeishiCardDto(row) };
    }
  }

  const existing = await findMeishiCard(db, userId, input.id);
  return {
    status: "conflict",
    card: existing ? toMeishiCardDto(existing) : null,
  };
}

export async function deleteMyMeishiCard(
  db: DrizzleDb,
  userId: string,
  id: string,
): Promise<{ defaultCardId: string | null }> {
  const now = new Date();
  const [, , userRows] = await db.batch([
    db
      .delete(meishiCards)
      .where(and(eq(meishiCards.userId, userId), eq(meishiCards.id, id))),
    db
      .update(users)
      .set({
        defaultMeishiCardId: sql<string | null>`(
          SELECT ${meishiCards.id} FROM ${meishiCards}
          WHERE ${meishiCards.userId} = ${userId}
          ORDER BY ${meishiCards.createdAt} ASC, ${meishiCards.id} ASC
          LIMIT 1
        )`,
        updatedAt: now,
      })
      .where(and(eq(users.id, userId), eq(users.defaultMeishiCardId, id))),
    db
      .select({ defaultMeishiCardId: users.defaultMeishiCardId })
      .from(users)
      .where(eq(users.id, userId)),
  ]);

  return { defaultCardId: userRows[0]?.defaultMeishiCardId ?? null };
}

export async function setMyDefaultMeishiCard(
  db: DrizzleDb,
  userId: string,
  cardId: string | null,
): Promise<{ ok: true; defaultCardId: string | null } | { ok: false }> {
  const nowSec = toUnixSeconds();
  if (cardId === null) {
    await db.run(sql`
      UPDATE ${users}
      SET default_meishi_card_id = NULL, updated_at = ${nowSec}
      WHERE ${users.id} = ${userId}
    `);
    return { ok: true, defaultCardId: null };
  }

  const updated = await db.run(sql`
    UPDATE ${users}
    SET default_meishi_card_id = ${cardId}, updated_at = ${nowSec}
    WHERE ${users.id} = ${userId}
      AND EXISTS (
        SELECT 1 FROM ${meishiCards}
        WHERE ${meishiCards.userId} = ${userId}
          AND ${meishiCards.id} = ${cardId}
      )
  `);

  if (updated.meta.changes === 0) {
    return { ok: false };
  }
  return { ok: true, defaultCardId: cardId };
}
