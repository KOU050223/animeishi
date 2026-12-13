import { createMiddleware } from "hono/factory";
import type { Context } from "hono";
import { createDb } from "@api/db/client";
import { annictRepository } from "@api/features/annict/repository";
import {
  AnnictTokenDecryptError,
  assertEncryptionKey,
  decryptToken,
} from "./crypto";
import { createAnnictWorkCatalog, type AnnictWorkCatalog } from "./workCatalog";

export const ANNICT_TOKEN_HEADER = "X-Annict-Token";

export type AnnictVariables = {
  Variables: {
    clerkUserId: string;
    annictToken: string;
  };
};

type AnnictTokenBindings = {
  DB: D1Database;
  ANNICT_ENCRYPTION_KEY?: string;
  ANNICT_SHARED_READ_TOKEN?: string;
};

export type AnnictWorkCatalogVariables = {
  Variables: {
    clerkUserId: string;
    annictWorkCatalog: AnnictWorkCatalog;
  };
};

function annictTokenRequired(c: Context) {
  return c.json(
    { error: "Annict token is required", code: "annict_token_required" },
    401,
  );
}

export const requireAnnictToken = createMiddleware<AnnictVariables>(
  async (c, next) => {
    const token = await resolveAnnictToken(c);
    if (!token) return annictTokenRequired(c);
    c.set("annictToken", token);
    await next();
  },
);

export const requireAnnictWorkCatalog =
  createMiddleware<AnnictWorkCatalogVariables>(async (c, next) => {
    const catalog = await resolveAnnictWorkCatalog(c);
    if (!catalog) return annictTokenRequired(c);
    c.set("annictWorkCatalog", catalog);
    await next();
  });

export function sharedAnnictReadToken(c: Context): string | null {
  const { ANNICT_SHARED_READ_TOKEN } = c.env as AnnictTokenBindings;
  return ANNICT_SHARED_READ_TOKEN?.trim() || null;
}

export async function resolveAnnictWorkCatalog(
  c: Context,
): Promise<AnnictWorkCatalog | null> {
  const userToken = await resolveAnnictToken(c);
  if (userToken) return createAnnictWorkCatalog(userToken, "user");
  const sharedToken = sharedAnnictReadToken(c);
  if (sharedToken) return createAnnictWorkCatalog(sharedToken, "shared");
  return null;
}

export async function resolveAnnictToken(c: Context): Promise<string | null> {
  const header = c.req.header(ANNICT_TOKEN_HEADER)?.trim();
  if (header) return header;

  const clerkUserId = c.get("clerkUserId") as string | undefined;
  if (!clerkUserId) return null;

  const { DB, ANNICT_ENCRYPTION_KEY } = c.env as AnnictTokenBindings;
  if (!ANNICT_ENCRYPTION_KEY) return null;

  const db = createDb(DB);
  const row = await annictRepository(db, clerkUserId).getAnnictTokenRow();
  if (!row) return null;

  await assertEncryptionKey(ANNICT_ENCRYPTION_KEY);

  try {
    return await decryptToken(row.encryptedToken, ANNICT_ENCRYPTION_KEY);
  } catch (err) {
    if (err instanceof AnnictTokenDecryptError) return null;
    throw err;
  }
}
